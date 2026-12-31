import { extractDocument } from "../frontend/src/browser/document.js";

// Runs only after Analyze This Page, in Chrome's isolated world for the active document.
(() => {
  if (window.__termsanalyzerInjected) return;
  window.__termsanalyzerInjected = true;

  const labels = ['unfair', 'potentially_unfair'];

  function extract() {
    return extractDocument(document.body, node => {
      const parent = node.parentElement;
      return parent.getClientRects().length && getComputedStyle(parent).visibility === 'visible';
    });
  }

  function clear() {
    for (const label of labels) CSS.highlights.delete('termsanalyzer-' + label);
  }

  function highlight(clauses) {
    clear();
    const { text, positions, error } = extract();
    if (error) return { error };
    const groups = { unfair: new Highlight(), potentially_unfair: new Highlight() };
    let cursor = 0;
    let i = 0;
    for (const { clause, label } of clauses) {
      const start = text.indexOf(clause, cursor);
      if (start < 0) continue;
      cursor = start + clause.length;
      if (!labels.includes(label)) continue;
      while (i < positions.length && positions[i].end <= start) i++;
      const first = positions[i];
      while (i < positions.length && positions[i].end < cursor) i++;
      const last = positions[i];
      if (!first || !last) continue;
      const range = new Range();
      range.setStart(first.node, first.offset + start - first.start);
      range.setEnd(last.node, last.offset + cursor - last.start);
      groups[label].add(range);
    }
    for (const label of labels) CSS.highlights.set('termsanalyzer-' + label, groups[label]);
    return { highlighted: groups.unfair.size + groups.potentially_unfair.size };
  }

  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (message.type === 'EXTRACT_TEXT') {
      clear();
      const { text, error } = extract();
      reply({ text, error, title: document.title });
    } else if (message.type === 'HIGHLIGHT_CLAUSES') {
      reply(highlight(message.clauses));
    } else if (message.type === 'CLEAR_HIGHLIGHTS') {
      clear();
      reply({ ok: true });
    }
  });
})();
