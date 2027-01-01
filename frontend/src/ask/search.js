// Embeddings are normalized in the exported MiniLM model. The dot product is
// cosine similarity, not a probability that the passage answers the question.
const stop = new Set("the are has does they this you your their from what how who when for can will may then these with have about would could should our that any which under and where being why tell document policy terms agreement".split(" "));
const words = text => (text.toLowerCase().match(/[a-z]{3,}/g) || []).filter(w => !stop.has(w));
const topics = [
  /\b(?:sell|sale|sold|selling|sells)\b/i,
  /\b(?:refund\w*|reimburs\w*|money back)\b/i,
  /\b(?:arbitrat\w*|disput\w*|court|lawsuit|sue)\b/i,
  /\b(?:delet\w*|eras\w*|remov\w*|purge\w*)\b/i,
  /\b(?:cancel\w*|terminat\w*|clos\w*|suspend\w*|suspension|shut down|end|ending|discontinu\w*|deactivat\w*)\b/i,
  /\b(?:own|owns|ownership|copyright|license|licence|intellectual property)\b/i,
  /\b(?:share|sharing|shared|shares|disclos\w*|third.part\w*|transfer\w*)\b/i,
];

export function quickAnswer(question, clauses) {
  const direct = question.match(/^(?:show\s+|explain\s+)?(?:clause\s*#?|#)\s*(\d+)\s*[?.]?$/i);
  if (direct) {
    const index = Number(direct[1]) - 1;
    return clauses[index] ? { indices: [index], message: "Here is the original wording." }
      : { indices: [], message: "I couldn’t find that clause number in this report." };
  }
  if (!/^(?:(?:what are|show me|list|which are) )?(?:the |my |our )?(?:(?:top|main|biggest|highest|most|major|three|3) )*(?:risks?|risky clauses|unfair clauses|flagged clauses|red flags)(?: in (?:this|the) (?:document|agreement|policy))?[?.!]?$/i.test(question)) return null;
  const flagged = clauses.map((c, index) => ({ ...c, index })).filter(c => c.label !== "fair")
    .sort((a, b) => b.risk_score - a.risk_score || b.confidence - a.confidence);
  return {
    indices: flagged.slice(0, 3).map(item => item.index),
    message: flagged.length ? `The model flagged ${flagged.length} of ${clauses.length} clauses. Review these first.`
      : "The model didn’t flag any analyzed clauses. It can still miss risks.",
  };
}

export function passages(text) {
  // Overlap windows so the encoder's token limit doesn't hide the end of long clauses.
  const parts = text.split(/\s+/);
  const chunks = [];
  for (let i = 0; i < parts.length; i += 96) {
    chunks.push(parts.slice(i, i + 120).join(" "));
    if (i + 120 >= parts.length) break;
  }
  return chunks;
}

export function rank(question, vector, documents, vectors, previous) {
  const tokens = words(question);
  const intent = topics.filter(topic => topic.test(question));
  const followUp = /^(?:and |what about |how about |does that |can they do that |what if )/i.test(question);
  const scores = documents.map((text, index) => {
    let similarity = -1;
    for (const embedding of vectors[index]) {
      let score = 0;
      for (let i = 0; i < vector.length; i++) score += vector[i] * embedding[i];
      similarity = Math.max(similarity, score);
    }
    const matches = new Set(words(text));
    const overlap = tokens.filter(w => matches.has(w)).length / Math.max(1, tokens.length);
    // Don't cite a data download right as evidence about a sale, for example.
    if (intent.some(pattern => !pattern.test(text))) return null;
    if (similarity < 0.42 && !(similarity >= 0.31 && overlap >= 0.45)) return null;
    return { index, score: similarity + 0.09 * overlap + (followUp && index === previous ? 0.06 : 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score);
  const seen = new Set();
  const indices = [];
  for (const { index, score } of scores) {
    if (indices.length === 3 || score < scores[0].score - 0.12) break;
    if (seen.has(documents[index])) continue;
    seen.add(documents[index]);
    indices.push(index);
  }
  return { indices, message: indices.length
    ? (indices.length === 1 ? "I found one closely related clause." : "These clauses are the closest matches.")
    : "I couldn’t find a close match in the analyzed clauses. Try another wording or check the full document." };
}
