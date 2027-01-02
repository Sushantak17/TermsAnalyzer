// The SQuAD 2 model scores the start and end of an answer, with CLS for
// "no answer". Only consider spans in the passage, never in the question.
export function bestSpan({ tokens, token_type_ids: types }, start, end) {
  let best = null;
  const empty = start[0] + end[0];
  const first = types.indexOf(1);
  if (first < 0) return null;
  for (let i = first; i < tokens.length - 1; i++) {
    if (tokens[i].startsWith("##")) continue;
    for (let j = i; j < Math.min(tokens.length - 1, i + 48); j++) {
      if (tokens[j + 1].startsWith("##")) continue;
      const margin = start[i] + end[j] - empty;
      if (margin > 0 && (!best || margin > best.margin)) best = { i, j, margin };
    }
  }
  return best;
}

// The JS tokenizer doesn't supply offsets. Verify WordPieces against the
// original text before displaying a highlight. Never display decoded tokens.
export function sourceSpan(text, encoding, span) {
  if (!span) return null;
  const positions = [];
  let compact = "";
  for (let p = 0; p < text.length;) {
    const char = String.fromCodePoint(text.codePointAt(p));
    const part = char.toLowerCase().normalize("NFD").replace(/[\p{Mn}\p{Cf}\s]/gu, "");
    for (let k = 0; k < part.length; k++) positions.push({ start: p, end: p + char.length });
    compact += part;
    p += char.length;
  }
  let offset = 0;
  let start;
  for (let i = encoding.token_type_ids.indexOf(1); i <= span.j; i++) {
    const token = encoding.tokens[i].replace(/^##/, "");
    if (!compact.startsWith(token, offset)) return null;
    if (i === span.i) start = positions[offset].start;
    offset += token.length;
  }
  const end = positions[offset - 1].end;
  return { start, end, margin: span.margin };
}

export function makeReader(tokenizer, run) {
  return async (question, text) => {
    const input = tokenizer.encode(question, {
      text_pair: text, return_token_type_ids: true, truncation: "only_second", max_length: 512,
    });
    if (input.ids.length > 512) return null;
    const { start, end } = await run(input.ids, input.token_type_ids);
    return sourceSpan(text, input, bestSpan(input, start, end));
  };
}
