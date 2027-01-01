import { normalize, prepareQuery } from "./query.js";

// Embeddings are normalized in the exported MiniLM model. The dot product is
// cosine similarity, not a probability that the passage answers the question.
const stop = new Set("the are has does they this you your their from what how who when for can will may then these with have about would could should our that any which under and where being why tell document policy terms agreement".split(" "));
const words = text => (text.toLowerCase().match(/[a-z]{3,}/g) || []).filter(w => !stop.has(w));
// A general risk request can use many word orders. Leave any specific subject
// (e.g. "risks of selling my data") for document search instead.
const riskWords = /\b(?:risks?|riskier|risky|riskiest|unsafe|unfair|flagged|red ?flags?|dangerous|concerning|problematic|suspicious|sketchy|harmful|(?:watch|look) out for|(?:worry|worried|concerned) about|aware of|pay attention to)\b/g;
const generalWords = new Set(("a about agreement all an and any anything are as be big biggest bit can clause clauses " +
  "conditions contract could do document does explain find for give have here high highest highlight i if in involved is it " +
  "list look main major may me might most my of on ones or our out parts please point policy potential potentially " +
  "provisions report see seem service should show some summarize tell terms that the there these this three to top tos " +
  "us user users what what's which would you").split(" "));

function asksForRisks(text) {
  const rest = text.replace(riskWords, " ").replace(/\btop 3\b/g, "top");
  return rest !== text && (rest.match(/[a-z0-9']+/g) ?? []).every(word => generalWords.has(word));
}

export function quickAnswer(question, clauses) {
  const text = normalize(question);
  const byRisk = text.match(/^(?:is |was )?(?:clause *(?:number |#)?|#) *(\d+) (?:risky|unfair|flagged)$/);
  const direct = byRisk || text.match(/^(?:show (?:me )?|explain |what does |what is |what's |tell me about )?(?:clause *(?:number |#)?|#) *(\d+)(?: say| mean)?$/);
  if (direct) {
    const index = Number(direct[1]) - 1;
    if (!clauses[index]) return { indices: [], message: "I couldn’t find that clause number in this report." };
    const label = { fair: "fair", potentially_unfair: "potentially unfair", unfair: "clearly unfair" };
    return { indices: [index], message: byRisk
      ? `The model rated this clause ${label[clauses[index].label]}. Check the original wording below.`
      : "Here is the original wording." };
  }
  if (!asksForRisks(text)) return null;
  const flagged = clauses.map((clause, index) => ({ ...clause, index }))
    .filter(c => c.label !== "fair")
    .sort((a, b) => b.risk_score - a.risk_score || b.confidence - a.confidence);
  if (!flagged.length) {
    return { indices: [], message: "The model didn’t flag any analyzed clauses. It can still miss risks." };
  }
  const unfair = flagged.filter(item => item.label === "unfair").length;
  const total = clauses.length === 1 ? "1 clause" : `${clauses.length} clauses`;
  return {
    indices: flagged.slice(0, 3).map(item => item.index),
    message: `The model flagged ${flagged.length} of ${total} for review. ` +
      `It rated ${unfair} clearly unfair and ${flagged.length - unfair} potentially unfair.` +
      (flagged.length > 3 ? " Here are the top three. Open Clauses for the full list." : ""),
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

function dot(a, b) {
  let result = 0;
  for (let i = 0; i < a.length; i++) result += a[i] * b[i];
  return result;
}

export async function search(question, encode, documents, vectors, previous) {
  const query = prepareQuery(question);
  const vector = await encode(question);
  const alternate = query.expanded === question.toLowerCase().replace(/[.!?]+$/, "")
    ? null : await encode(query.expanded);
  return rank(question, vector, documents, vectors, previous, { alternate, query });
}

export function rank(question, vector, documents, vectors, previous, options = {}) {
  const { alternate, query = prepareQuery(question) } = options;
  const tokens = words(query.text);
  const followUp = /^(?:and |what about |how about |does that |can they do that |what if )/i.test(query.text);
  const scores = documents.map((text, index) => {
    const clause = text.toLowerCase();
    if (!query.accepts(clause)) return null;
    let similarity = -1;
    for (const embedding of vectors[index]) {
      similarity = Math.max(similarity, dot(vector, embedding));
      if (alternate) similarity = Math.max(similarity, dot(alternate, embedding));
    }
    const matches = new Set(words(text));
    const overlap = tokens.filter(w => matches.has(w)).length / Math.max(1, tokens.length);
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
