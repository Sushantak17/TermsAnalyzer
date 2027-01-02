import { test } from "node:test";
import assert from "node:assert/strict";
import { passages, quickAnswer, rank } from "../src/ask/search.js";
import { locateClauses } from "../src/ask/sources.js";

test("risk prompts rank flags and keep original clause numbers", () => {
  const clauses = [
    { label: "fair", risk_score: 1 }, { label: "potentially_unfair", risk_score: 3 },
    { label: "unfair", risk_score: 5 },
  ];
  assert.deepEqual(quickAnswer("What are the biggest risks?", clauses).indices, [2, 1]);
  assert.deepEqual(quickAnswer("Clause 1", clauses).indices, [0]);
  assert.deepEqual(quickAnswer("Clause 47", clauses).indices, []);
  assert.deepEqual(quickAnswer("Red flags", clauses.slice(0, 1)).indices, []);
  assert.equal(quickAnswer("What are the risks of sharing data?", clauses), null);
});

test("semantic search ranks only this report, avoids duplicate and weak citations", () => {
  const data = "You can download your data.";
  const docs = [data, "We may cancel your account.", data];
  const vectors = [[[0, 1, 0]], [[1, 0, 0]], [[0, 1, 0]]];
  assert.deepEqual(rank("Can I get my information?", [0, 1, 0], docs, vectors).indices, [0]);
  assert.deepEqual(rank("Can they close my account?", [1, 0, 0], docs, vectors).indices, [1]);
  assert.deepEqual(rank("Can they sell my data?", [0, 1, 0], docs, vectors).indices, []);
  assert.deepEqual(rank("Anything about flying?", [0, 0, 1], docs, vectors).indices, []);
});

test("citation offsets survive heading joins, repeated text, and unicode", () => {
  const text = "🔍 Rights.\n You can leave.\nYou can leave.";
  const refs = locateClauses(text, [{ clause: "🔍 Rights. You can leave." }, { clause: "You can leave." }]);
  assert.equal(text.slice(refs[0].start, refs[0].end), "🔍 Rights.\n You can leave.");
  assert.equal(refs[1].start, text.lastIndexOf("You"));
  const chunks = passages("word ".repeat(370) + "ending");
  assert.ok(chunks.at(-1).endsWith("ending"));
});

test("natural risk requests use report flags, while questions with a subject stay specific", () => {
  const clauses = [
    { label: "fair", risk_score: 1, confidence: 0.95 },
    { label: "potentially_unfair", risk_score: 3, confidence: 0.8 },
    { label: "unfair", risk_score: 5, confidence: 0.8 },
    { label: "unfair", risk_score: 5, confidence: 0.9 },
    { label: "potentially_unfair", risk_score: 3, confidence: 0.7 },
  ];
  for (const question of [
    "any clauses that are risky", "are there any risky clauses?", "How many clauses are risky?", "Which clauses are risky?",
    "Show me the red flags here!", "Please highlight high-risk terms.", "anything to watch out for?",
    "Can you tell me which clauses I should be worried about?", "ANY   RIKSY CLAUSES??",
  ]) {
    const result = quickAnswer(question, clauses);
    assert.deepEqual(result?.indices, [3, 2, 1], question);
    assert.match(result.message, /4 of 5 clauses/);
    assert.match(result.message, /2 clearly unfair and 2 potentially unfair/);
    assert.match(result.message, /top three/);
  }
  assert.deepEqual(quickAnswer("any clauses that are risky", clauses.slice(0, 1)).indices, []);
  assert.deepEqual(quickAnswer("Could you show me clause number 3 please?", clauses).indices, [2]);
  assert.deepEqual(quickAnswer("What does clause #4 say?", clauses).indices, [3]);
  assert.deepEqual(quickAnswer("Is clause 3 risky?", clauses).indices, [2]);
  assert.match(quickAnswer("Is clause 1 risky?", clauses).message, /rated this clause fair/);
  for (const question of ["Any risky clauses about refunds?", "What are the risks of selling data?"]) {
    assert.equal(quickAnswer(question, clauses), null, question);
  }
});

test("matching an action alone is insufficient when the subject differs", () => {
  const docs = ["You must not sell our services.", "We can terminate your account.",
    "You can download your personal data.", "Payments are non-refundable."];
  const vectors = docs.map(() => [[1, 0]]);
  const ask = q => rank(q, [1, 0], docs, vectors).indices;
  assert.deepEqual(ask("Will my info be sold?"), []);
  assert.deepEqual(ask("Do they keep my data?"), []);
  assert.deepEqual(ask("Can I cancel my subscription?"), []);
  assert.deepEqual(ask("Can I get my money back if I cancel?"), [3]);
  assert.deepEqual(ask("Can they block my acount?"), [1]);
  const sharing = ["We share data with partners.", "We do not sell your personal information."];
  assert.deepEqual(rank("Do they sell or share data?", [1, 0], sharing, vectors).indices, [0, 1]);
});
