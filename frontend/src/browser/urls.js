import { extractDocument } from "./document.js";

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

async function download(url, timeout, headers, cache = "default") {
  const response = await fetch(url, {
    headers, cache, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw Object.assign(new Error("Page request failed"), { status: response.status });
  return { body: await response.text(), type: response.headers.get("content-type") || "" };
}

class AccessError extends Error {
  constructor() {
    super("The site denied access or requires verification. Open the document and use Paste Text.");
  }
}

function checkAccess(text) {
  if (/^(?:just a moment|access denied|verify (?:that )?you are human|attention required|forbidden|error 403|captcha|enable javascript and cookies|checking your browser|please verify you are a human)\b/i.test(text.trim())) {
    throw new AccessError();
  }
}

export function readerText(body) {
  const markdown = body.match(/^Markdown Content:\s*([\s\S]+)$/m)?.[1];
  if (/^Warning:.*(?:401|403|407|captcha|blocked|authentication)/im.test(body)) throw new AccessError();
  if (/^Warning:.*(?:429|rate limit)/im.test(body)) throw Object.assign(new Error("Rate limit"), { status: 429 });
  if (!markdown || /^Warning:.*(?:error|failed)/im.test(body)) {
    throw new Error("The reader could not retrieve this document.");
  }
  const text = markdown
    .replace(/!\[[^\]]*\]\([^\n)]*\)/g, "")
    .replace(/\[([^\]\n]+)\]\([^\n)]*\)/g, "$1")
    .replace(/^ *(?:#{1,6}|[-*+]) +/gm, "")
    .replace(/\*\*|\u2060/g, "")
    .replace(/\s+/g, " ")
    .trim();
  checkAccess(text);
  if (text.split(/\s+/).length < 8) throw new Error("The page had too little readable text.");
  return text;
}

async function htmlText(html) {
  // Parse inertly. Never execute remote scripts or fetch embedded resources.
  const { parse } = await import("parse5");
  const { text, error } = extractDocument(parse(html));
  if (error) throw new RangeError(error);
  checkAccess(text);
  const title = html.match(/<title[^>]*>([^<]*)/i)?.[1] || "";
  checkAccess(title);
  if (/^\s*(?:403 forbidden|404 not found)/i.test(title)) throw new AccessError();
  return text.split(" ").length >= 8 ? text : "";
}

export async function readUrl(input, progress = () => {}, onSource = () => {}) {
  const url = parseAddress(input);
  let direct;
  try {
    direct = await download(url.href, 15000);
  } catch (error) {
    // Respect explicit access denials when the browser exposes the HTTP status.
    if (error.status === 429) throw new Error("The site is limiting requests. Try again later or use Paste Text.");
    if ([401, 403, 407, 451].includes(error.status)) {
      throw new AccessError();
    }
  }
  if (direct) {
    const { body, type } = direct;
    const text = type.includes("text/html") || !type ? await htmlText(body)
      : type.includes("text/plain") ? body.replace(/\s+/g, " ").trim() : "";
    checkAccess(text);
    if (text.split(" ").length >= 8) {
      onSource("Direct URL");
      return text;
    }
  }
  if (!canUseReader(url)) {
    throw new Error("Direct import failed. This link was not sent to Jina Reader. Use Paste Text.");
  }
  // Keep both attempts behind the same privacy check. A reader can return
  // HTTP 200 for an empty loading screen, or fail the HTML request's preflight.
  const reader = "https://r.jina.ai/" + url.href;
  for (const preferHtml of [true, false]) {
    progress(preferHtml ? "Importing public page with Jina Reader" : "Trying Jina Reader’s text format");
    try {
      const headers = preferHtml ? { "X-Respond-With": "html" } : undefined;
      const { body } = await download(reader, preferHtml ? 25000 : 18000, headers, "no-store");
      const html = /^\s*(?:<!doctype\s+html|<html\b)/i.test(body);
      const text = html ? await htmlText(body) : readerText(body);
      if (!text) throw new Error("Empty document");
      onSource(html ? "Jina Reader · HTML" : "Jina Reader · formatted text");
      return text;
    } catch (error) {
      if (error instanceof RangeError || error instanceof AccessError) throw error;
      if ([401, 403, 407, 451].includes(error.status)) throw new AccessError();
      if (error.status === 429) throw new Error("Jina Reader has reached its rate limit. Wait a minute or use Paste Text.");
      if (error.status === 404) throw new Error("The document was not found. Check the link or use Paste Text.");
      if (preferHtml && (!error.status || error.status === 408 || error.status >= 500)) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        continue;
      }
      if (error.name === "TimeoutError") throw new Error("Jina Reader timed out. Try again later or use Paste Text.");
      if (error instanceof TypeError || error.status) {
        throw new Error("Jina Reader is unavailable. Try again later or use Paste Text.");
      }
      throw new Error("The site didn’t return readable terms. Open the document and use Paste Text.");
    }
  }
}
