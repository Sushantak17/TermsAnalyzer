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
