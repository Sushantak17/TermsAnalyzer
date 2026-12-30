// Public URL imports always try the origin first. A second, explicit click is
// required before any URL is sent to an external reader.
export function parseAddress(input) {
  const value = input.trim();
  // Some chat apps copy links with Markdown formatting.
  const link = value.match(/^\[[^\]]*\]\((https:\/\/[^\s]+)\)$/i);
  let url;
  try {
    url = new URL(link?.[1] || value);
  } catch {
    throw new Error("Enter a complete HTTPS address.");
  }
  if (url.protocol !== "https:" || url.username || url.password) {
    throw new Error("Use an HTTPS link without embedded credentials.");
  }
  url.hash = "";
  return url;
}

export function canUseReader(url) {
  // No signed links, credentials, local addresses or nonstandard ports.
  return !url.search && !url.port && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname)
    && !/\.(localhost|local|internal|lan|home|invalid|test)$/i.test(url.hostname);
}

export class ReaderAvailable extends Error {}

async function download(url, timeout) {
  const response = await fetch(url, {
    credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error("Page request failed");
  return { body: await response.text(), type: response.headers.get("content-type") || "" };
}

export function readerText(body) {
  const markdown = body.match(/^Markdown Content:\s*([\s\S]+)$/m)?.[1];
  if (!markdown || /^Warning:.*(?:error|captcha|blocked)/im.test(body)
      || /^(?:just a moment|access denied|verify you are human|attention required)/im.test(markdown)) {
    throw new Error("The reader could not retrieve this document.");
  }
  const text = markdown
    .replace(/!\[[^\]]*\]\([^\n)]*\)/g, "")
    .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, "$1")
    .replace(/^ *(?:#{1,6}|[-*+]) +/gm, "")
    .replace(/\*\*|\u2060/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.split(/\s+/).length < 8) throw new Error("The page had too little readable text.");
  return text;
}

export async function readUrl(input, useReader = false) {
  const url = parseAddress(input);
  if (useReader) {
    if (!canUseReader(url)) throw new Error("Use Paste Text for private links or URLs with query parameters.");
    try {
      const { body } = await download("https://r.jina.ai/" + url.href, 35000);
      return readerText(body);
    } catch {
      throw new Error("Jina Reader couldn’t retrieve the document. Try again later or use Paste Text.");
    }
  }

  try {
    const { body, type } = await download(url.href, 15000);
    if (type.includes("text/plain") && body.trim()) return body;
    if (type.includes("text/html") || !type) {
      // Parse inertly, without creating a DOM or loading embedded resources.
      const { parse } = await import("parse5");
      const skip = new Set(["script", "style", "nav", "footer", "header", "noscript", "svg", "head"]);
      function extract(node) {
        if (skip.has(node.nodeName)) return "";
        return node.nodeName === "#text" ? node.value : (node.childNodes || []).map(extract).join(" ");
      }
      const text = extract(parse(body)).replace(/\s+/g, " ").trim();
      if (text.split(" ").length >= 8) return text;
    }
  } catch {
    // Browsers intentionally do not distinguish a CORS rejection from many network errors.
  }
  if (canUseReader(url)) throw new ReaderAvailable(url.href);
  throw new Error("Couldn’t import this page directly. Remove any query parameters from the public link or use Paste Text.");
}
