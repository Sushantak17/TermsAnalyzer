import { readUrl, parseAddress } from "./urls.js";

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

export async function analyze(type, input, progress) {
  progress("Reading document");
  let text = input;
  let source;
  if (type === "pdf") text = await readPdf(input);
  if (type === "url") {
    const url = parseAddress(input);
    try {
      text = await readUrl(url.href, progress, value => { source = value; });
    } catch (error) {
      throw Object.assign(error, { documentUrl: url.href });
    }
  }
  worker ??= new Worker(new URL("./inference.worker.js", import.meta.url), { type: "module" });
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data }) => {
      if (data.message) progress(data.message);
      else if (data.error) reject(new Error(data.error));
      else resolve(source ? { ...data.result, source } : data.result);
    };
    worker.onerror = () => {
      worker.terminate();
      worker = null;
      reject(new Error("Browser analysis couldn’t start. Try a current desktop browser or view the sample report."));
    };
    worker.postMessage(text);
  });
}
