let worker;

async function readPdf(file) {
  if (file.size > 20 * 1024 * 1024) throw new Error("Choose a PDF smaller than 20 MB.");
  const pdf = await import("pdfjs-dist");
  const { default: src } = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdf.GlobalWorkerOptions.workerSrc = src;
  const task = pdf.getDocument({ data: await file.arrayBuffer() });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      pages.push(content.items.map(item => item.str).join(" "));
    }
    const text = pages.join("\n").trim();
    if (!text) throw new Error("No selectable text found. Scanned PDFs need OCR first.");
    return text;
  } finally {
    await task.destroy();
  }
}

async function readUrl(url) {
  if (!/^https:\/\//i.test(url.trim())) throw new Error("Enter an HTTPS address.");
  let response;
  try {
    response = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error();
  } catch {
    throw new Error("This page couldn’t be read directly. Open it and copy its contents into Paste Text.");
  }
  const html = await response.text();
  if (response.headers.get("content-type")?.includes("text/plain")) return html;
  // Parse without creating a DOM or loading any scripts or images from the source.
  const { parse } = await import("parse5");
  const skip = new Set(["script", "style", "nav", "footer", "header", "noscript", "svg", "head"]);
  function extract(node) {
    if (skip.has(node.nodeName)) return "";
    return node.nodeName === "#text" ? node.value : (node.childNodes || []).map(extract).join(" ");
  }
  return extract(parse(html)).replace(/\s+/g, " ").trim();
}

export async function analyze(type, input, progress) {
  progress("Reading document");
  const text = type === "pdf" ? await readPdf(input) : type === "url" ? await readUrl(input) : input;
  worker ??= new Worker(new URL("./inference.worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.message) progress(data.message);
      else if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      reject(new Error("Browser analysis couldn’t start. Try a current desktop browser or view the sample report."));
    };
    worker.postMessage(text);
  });
}
