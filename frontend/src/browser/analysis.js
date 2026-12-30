// Approximate English syllables for the browser's Flesch estimates.
function syllable(word) {
  const stem = word.toLowerCase().replace(/(?:[^aeiouy]e|ed|es)$/, "");
  return Math.max(1, stem.match(/[aeiouy]+/g)?.length ?? 0);
}

export function segment(text) {
  const sentences = Array.from(
    new Intl.Segmenter("en", { granularity: "sentence" }).segment(text),
    ({ segment }) => segment.trim()
  ).filter(Boolean);
  const clauses = [];
  for (const sentence of sentences) {
    const last = clauses.at(-1);
    if (last && last.split(/\s+/).length < 8 && (last + " " + sentence).split(/\s+/).length <= 200) {
      clauses[clauses.length - 1] += " " + sentence;
    } else {
      clauses.push(sentence);
    }
  }
  return { sentences, clauses: clauses.filter(c => c.split(/\s+/).length >= 8) };
}

export function classify(logits) {
  const best = Math.max(...logits);
  const index = logits.indexOf(best);
  const total = Array.from(logits).reduce((sum, x) => sum + Math.exp(x - best), 0);
  return {
    label: ["fair", "potentially_unfair", "unfair"][index],
    risk_score: 1 + 2 * index,
    confidence: Number((1 / total).toFixed(3)),
  };
}

export function matches(embedding, vectors, cases) {
  return cases.map((entry, i) => {
    let score = 0;
    for (let j = 0; j < embedding.length; j++) {
      score += vectors[i * embedding.length + j] * embedding[j];
    }
    return { ...entry, similar_clause: entry.clause_text, similarity: score };
  }).sort((a, b) => b.similarity - a.similarity).slice(0, 3);
}

function readability(text, sentenceCount) {
  const words = text.match(/[a-z]+(?:['’][a-z]+)?/gi) || [];
  const perSentence = words.length / sentenceCount;
  const perWord = words.reduce((sum, word) => sum + syllable(word), 0) / Math.max(1, words.length);
  const grade = 0.39 * perSentence + 11.8 * perWord - 15.59;
  const ease = 206.835 - 1.015 * perSentence - 84.6 * perWord;
  const [level, description] = grade <= 8 ? ["Easy", "Readable by most adults"]
    : grade <= 12 ? ["Moderate", "High school reading level"]
    : grade <= 16 ? ["Difficult", "College-level reading required"]
    : ["Very Difficult", "Graduate-level reading required"];
  return {
    grade_level: Number(grade.toFixed(1)), reading_ease: Number(ease.toFixed(1)),
    level, description, word_count: words.length, sentence_count: sentenceCount,
  };
}

export function report(text, clauses, sentenceCount) {
  const breakdown = { fair: 0, potentially_unfair: 0, unfair: 0 };
  let sum = 0;
  for (const item of clauses) {
    breakdown[item.label]++;
    sum += item.risk_score;
  }
  const avg = sum / clauses.length;
  const risk = avg <= 1.5 ? "Low Risk" : avg <= 2.5 ? "Medium Risk"
    : avg <= 3.5 ? "High Risk" : "Very High Risk";
  const categories = [...new Set(clauses.map(c => c.category).filter(c => c !== "General"))];
  const summary = {
    breakdown, overall_risk: risk, average_risk_score: Number(avg.toFixed(2)),
    total_clauses: clauses.length,
  };
  const summary_text = `The model flagged ${breakdown.unfair + breakdown.potentially_unfair} of ${clauses.length} clauses for review. `
    + (categories.length ? `Related topics include ${categories.slice(0, 3).join(", ")}. ` : "")
    + `Average risk score: ${summary.average_risk_score}/5. Review the original wording before making a decision.`;
  return { raw_text: text, clauses, summary, summary_text, readability: readability(text, sentenceCount) };
}
