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
  // This is a conservative screen, not proof that the document is public.
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.port) return false;
  const host = url.hostname;
  if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(host)
      || /\.(localhost|local|internal|lan|home|invalid|test|corp|intranet|arpa|onion)$/i.test(host)
      || /^(localhost|intranet|internal|private|vpn)\./i.test(host)
      || host === "r.jina.ai") return false;

  // Skip unusual characters, common account routes and opaque access keys.
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return false;
  }
  return /^[\p{L}\p{N}/._~-]*$/u.test(path)
    && !/(?:^|[/._~-])(private|account|auth|oauth2?|login|signin|invite|reset|password|token|secret|share|shared|session|sso)(?:[/._~-]|$)/i.test(path)
    && !/[a-z0-9]{24,}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/i.test(path);
}

async function download(url, timeout) {
  const response = await fetch(url, {
    credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw Object.assign(new Error("Page request failed"), { status: response.status });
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

export async function readUrl(input, progress = () => {}) {
  const url = parseAddress(input);
  try {
    const { body, type } = await download(url.href, 15000);
    if (type.includes("text/plain") && body.trim().split(/\s+/).length >= 8) return body;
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
  } catch (error) {
    // Respect explicit access denials when the browser exposes the HTTP status.
    if ([401, 403, 407].includes(error.status)) {
      throw new Error("The site denied access. Open the document and use Paste Text.");
    }
  }
  if (!canUseReader(url)) {
    throw new Error("Direct import failed. This link was not sent to Jina Reader. Use Paste Text.");
  }
  progress("Importing public page with Jina Reader");
  try {
    const { body } = await download("https://r.jina.ai/" + url.href, 35000);
    return readerText(body);
  } catch {
    throw new Error("Jina Reader couldn’t retrieve the document. Try again later or use Paste Text.");
  }
}
