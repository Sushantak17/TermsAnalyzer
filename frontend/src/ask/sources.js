// Sentence segmentation can join a heading to its paragraph with a space.
// Keep offsets in the original text, including line breaks and repeated clauses.
export function locateClauses(raw, clauses) {
  const offsets = [];
  const compact = raw.replace(/\s+|\S/g, (part, offset) => {
    offsets.push(offset);
    return part.length > 1 || /\s/.test(part) ? " " : part;
  });
  offsets.push(raw.length);
  let cursor = 0;
  return clauses.map(item => {
    const phrase = item.clause.replace(/\s+/g, " ");
    const start = compact.indexOf(phrase, cursor);
    if (start < 0) return null;
    cursor = start + phrase.length;
    return { start: offsets[start], end: offsets[cursor] };
  });
}

// Classification can skip a short line (e.g. a deadline). Keep those ranges
// searchable without changing the report's clause numbering or risk counts.
export function searchableSources(raw, clauses) {
  const ranges = locateClauses(raw, clauses);
  const sources = clauses.map((item, index) => ({ ...item, range: ranges[index] }));
  function gap(start, end) {
    const part = raw.slice(start, end);
    const clause = part.trim();
    if (!clause) return;
    start += part.indexOf(clause);
    sources.push({ clause, range: { start, end: start + clause.length } });
  }
  let cursor = 0;
  for (const range of ranges) {
    if (!range) continue;
    gap(cursor, range.start);
    cursor = range.end;
  }
  gap(cursor, raw.length);
  return sources;
}
