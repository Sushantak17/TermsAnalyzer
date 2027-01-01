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
