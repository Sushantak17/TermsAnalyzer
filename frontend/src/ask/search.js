import { normalize, prepareQuery } from "./query.js";

// Embeddings are normalized in the exported MiniLM model. The dot product is
// cosine similarity, not a probability that the passage answers the question.
const stop = new Set("the are has does they this you your their from what how who when for can will may then these with have about would could should our that any which under and where being why tell document policy terms agreement".split(" "));
const words = text => (text.toLowerCase().match(/[a-z]{3,}/g) || []).filter(w => !stop.has(w));
// A general risk request can use many word orders. Leave any specific subject
// (e.g. "risks of selling my data") for document search instead.
const riskWords = /\b(?:risks?|riskier|risky|riskiest|unsafe|unfair|flagged|red ?flags?|dangerous|concerning|problematic|suspicious|sketchy|harmful|(?:watch|look) out for|(?:worry|worried|concerned) about|aware of|pay attention to)\b/g;
const generalWords = new Set(("a about agreement all an and any anything are as be big biggest bit can clause clauses " +
  "conditions contract could do document does explain find for give have here high highest highlight how i if in involved is it many " +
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
  const overview = /^(?:(?:give me |show me )?(?:a |an )?(?:brief |short |quick )?(?:summary|overview)(?: of)?|summari[zs]e|what(?: is|'s)) (?:this|the)(?: (?:document|policy|agreement|report|contract|terms))?(?: about)?$/.test(text)
    || /^(?:summari[zs]e|summary|overview|how many clauses(?: are there| are in this document)?)$/.test(text);
  if (!overview && !asksForRisks(text)) return null;
  const flagged = clauses.map((clause, index) => ({ ...clause, index }))
    .filter(c => c.label !== "fair")
    .sort((a, b) => b.risk_score - a.risk_score || b.confidence - a.confidence);
  if (overview) {
    const examples = flagged.length ? flagged : clauses.map((item, index) => ({ ...item, index }));
    return {
      message: `Report overview · ${clauses.length} analyzed, ${flagged.length} flagged for review. ` +
        (flagged.length ? "Here are the highest-rated risks." : "Here are the first passages. The model can miss risks."),
      indices: examples.slice(0, 3).map(item => item.index),
    };
  }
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

function windows(text) {
  // Slice instead of rejoining so the reader can point to an exact source range.
  const parts = [...text.matchAll(/\S+/g)];
  const chunks = [];
  for (let i = 0; i < parts.length; i += 96) {
    const start = parts[i].index;
    const last = parts[Math.min(i + 119, parts.length - 1)];
    chunks.push({ start, text: text.slice(start, last.index + last[0].length) });
    if (i + 120 >= parts.length) break;
  }
  return chunks;
}

export function passages(text) {
  return windows(text).map(part => part.text);
}

function dot(a, b) {
  let result = 0;
  for (let i = 0; i < a.length; i++) result += a[i] * b[i];
  return result;
}

function candidates(question, vector, documents, vectors, previous, options) {
  const { alternate, query = prepareQuery(question), contextual } = options;
  const tokens = words(query.text);
  const followUp = /^(?:and |what about |how about |does that |can they do that |what if )/i.test(query.text);
  const scores = [];
  for (const [index, text] of documents.entries()) {
    if (contextual && index !== previous) continue;
    if (!query.accepts(text.toLowerCase())) continue;
    const parts = windows(text);
    for (const [part, embedding] of vectors[index].entries()) {
      const similarity = Math.max(dot(vector, embedding), alternate ? dot(alternate, embedding) : -1);
      const matches = new Set(words(parts[part].text));
      const overlap = tokens.filter(w => matches.has(w)).length / Math.max(1, tokens.length);
      const close = similarity >= 0.42 || (similarity >= 0.31 && overlap >= 0.45);
      // Wider recall only for the reader. Weak matches cannot become citations
      // merely because they share a word or were in the previous turn.
      const prior = contextual;
      if (!close && !prior && similarity < 0.24 && overlap < 0.5) continue;
      const score = similarity + 0.09 * overlap + (followUp && index === previous ? 0.06 : 0);
      scores.push({ index, score, close, prior, ...parts[part] });
    }
  }
  return scores.sort((a, b) => b.score - a.score);
}

function related(scores, documents) {
  const seen = new Set();
  const indices = [];
  const strong = scores.filter(item => item.close);
  for (const { index, score } of strong) {
    if (indices.length === 3 || score < strong[0].score - 0.12) break;
    if (seen.has(documents[index])) continue;
    seen.add(documents[index]);
    indices.push(index);
  }
  return { indices, message: indices.length
    ? (indices.length === 1 ? "I found one closely related clause." : "These passages are the closest matches.")
    : "I couldn’t find a close match in this document. Try another wording or check the full text." };
}

export function rank(question, vector, documents, vectors, previous, options = {}) {
  return related(candidates(question, vector, documents, vectors, previous, options), documents);
}

// Reject common mismatches such as an adverb for a place or a jurisdiction
// for a numeric limit. A rejected span can still leave a useful full citation.
function plausibleAnswer(question, answer) {
  if (!/[\p{L}\d]/u.test(answer)) return false;
  if (/\bwhere\b/.test(question) && /^(?:(?:in)?formal(?:ly)?|binding|exclusively|individually|privately|directly)$/i.test(answer)) return false;
  if (/\b(?:how (?:many|much|old)|minimum age|maximum liability)\b/.test(question)) {
    return /\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|hundred|thousand|free|no charge|unlimited|none)\b/i.test(answer);
  }
  return true;
}

export async function search(question, encode, documents, vectors, previous, loadReader) {
  const query = prepareQuery(question);
  const vector = await encode(question);
  const alternate = query.expanded === question.toLowerCase().replace(/[.!?]+$/, "")
    ? null : await encode(query.expanded);
  // Keep a short follow-up within the prior citation to avoid borrowing an unrelated deadline.
  const contextual = previous !== undefined && /^(?:and )?(?:how (?:long|much|often|soon|old)|when|where|why|who|how (?:can|do) i do (?:that|it)|what is the deadline)$|\b(?:that|this|it|them) (?:take|last|cost|expire|apply)\b/.test(query.text);
  const scores = candidates(question, vector, documents, vectors, previous, { alternate, query, contextual });
  const result = related(scores, documents);
  // Span extraction is for information questions. A fragment like "sell"
  // would lose the negation in "we never sell" for a yes/no question.
  if (!loadReader || !scores.length || !/^(?:and |tell me |if [^,]+, )?(?:how|when|where|which|why|who|whose|what)\b/.test(query.text)) return result;
  let best;
  try {
    const read = await loadReader();
    for (const candidate of scores.slice(0, 6)) {
      const span = await read(question, candidate.text);
      if (!span || span.margin < (candidate.close || candidate.prior ? 3 : 6)) continue;
      const answer = candidate.text.slice(span.start, span.end);
      if (!plausibleAnswer(query.text, answer)) continue;
      const score = span.margin + 4 * candidate.score;
      if (!best || score > best.score) {
        best = { index: candidate.index, score, start: candidate.start + span.start, end: candidate.start + span.end };
      }
    }
  } catch {
    if (result.indices.length) result.message = "The answer reader is unavailable. Here are related passages.";
    return result;
  }
  if (!best) {
    if (result.indices.length) result.message = "I couldn’t confirm an exact answer. These passages may help.";
    return result;
  }
  const indices = [best.index, ...result.indices.filter(i => documents[i] !== documents[best.index])].slice(0, 3);
  return { indices, highlight: { start: best.start, end: best.end }, message: "Possible answer from the document" };
}
