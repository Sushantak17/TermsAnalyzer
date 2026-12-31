// One extraction policy for a live Chrome document and inert parse5 HTML.
// Keep word offsets only in the extension, where they map flags back to DOM ranges.
const skip = new Set("head nav footer header aside script style noscript iframe svg form textarea template button select".split(" "));
const blocks = new Set("address article blockquote br dd details div dl dt h1 h2 h3 h4 h5 h6 hr li main ol p pre section summary table td th tr ul".split(" "));

function attr(node, name) {
  return node.getAttribute ? node.getAttribute(name) : node.attrs?.find(a => a.name === name)?.value ?? null;
}

function tag(node) {
  return node.nodeName.toLowerCase();
}

function navigationLabel(node) {
  if (!/^h[1-6]$/.test(tag(node)) || !attr(node, "id")) return false;
  const id = attr(node, "id");
  return Array.from(node.parentNode.childNodes).some(sibling =>
    tag(sibling) === "nav" && attr(sibling, "aria-labelledby")?.split(/\s+/).includes(id));
}

function exclude(node) {
  return skip.has(tag(node)) || navigationLabel(node) || attr(node, "role") === "navigation" ||
    attr(node, "hidden") !== null || attr(node, "aria-hidden") === "true" ||
    attr(node, "contenteditable") !== null ||
    /(?:^|\s)(?:cookie-banner|sidebar|menu|sr-only|visually-hidden)(?:\s|$)/.test(attr(node, "class") || "") ||
    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(attr(node, "style") || "");
}

function contentRoot(root) {
  let fallback;
  const pending = [root];
  while (pending.length) {
    const node = pending.pop();
    if (exclude(node)) continue;
    if (tag(node) === "main" || attr(node, "role") === "main") return node;
    if (!fallback && (tag(node) === "article" || attr(node, "id") === "content" ||
        /(?:^|\s)(?:terms|privacy-policy|tos|legal)(?:\s|$)/.test(attr(node, "class") || ""))) {
      fallback = node;
    }
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      const child = node.childNodes[i];
      if (child.tagName) pending.push(child);
    }
  }
  return fallback || root;
}

export function extractDocument(root, visible) {
  const positions = [];
  let text = "";
  let separate = false;
  const pending = [contentRoot(root)];
  while (pending.length) {
    const node = pending.pop();
    if (node === null) {
      separate = true;
    } else if (node.nodeName === "#text") {
      const data = node.data ?? node.value;
      if (visible && !visible(node)) continue;
      // Preserve punctuation and words split by inline markup.
      let offset = 0;
      for (const match of data.matchAll(/\S+/g)) {
        if (text && (separate || match.index > offset)) text += " ";
        const start = text.length;
        text += match[0];
        if (text.length > 100000) return { error: "This page exceeds 100,000 characters. Use Paste Text in the web app to review it in sections." };
        if (visible) positions.push({ node, offset: match.index, start, end: text.length });
        offset = match.index + match[0].length;
        separate = false;
      }
      if (offset < data.length) separate = true;
    } else if (node.childNodes && !exclude(node)) {
      if (blocks.has(tag(node))) {
        separate = true;
        pending.push(null);
      }
      const closed = tag(node) === "details" && attr(node, "open") === null;
      for (let i = node.childNodes.length - 1; i >= 0; i--) {
        const child = node.childNodes[i];
        if (!closed || tag(child) === "summary") pending.push(child);
      }
    }
  }
  return { text, positions };
}
