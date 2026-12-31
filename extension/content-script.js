// Runs only after Analyze This Page, in Chrome's isolated world for the active document.
(() => {
  if (window.__termsanalyzerInjected) return;
  window.__termsanalyzerInjected = true;

  const excluded = 'nav, footer, header, aside, [role="navigation"], script, style, noscript, iframe, svg, form, textarea, [contenteditable], [hidden], [aria-hidden="true"], .cookie-banner, .sidebar, .menu';
  const labels = ['unfair', 'potentially_unfair'];

  function extract() {
    const root = document.querySelector('main, [role="main"]') ||
      document.querySelector('.terms, .privacy-policy, .tos, .legal, article, #content') ||
      document.body;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const words = [];
    const positions = [];
    let length = 0;
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!node.data.trim() || parent.closest(excluded) || !parent.getClientRects().length ||
          getComputedStyle(parent).visibility !== 'visible') continue;
      // Keep ranges for whole words so links/emphasis inside clauses can be highlighted.
      for (const match of node.data.matchAll(/\S+/g)) {
        const word = match[0];
        positions.push({ node, offset: match.index, start: length, end: length + word.length });
        words.push(word);
        length += word.length + 1;
        if (length > 100001) return { error: 'This page exceeds 100,000 characters. Use Paste Text in the web app to review it in sections.' };
      }
    }
    return { text: words.join(' '), positions };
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
