import { test } from "node:test";
import assert from "node:assert/strict";
import { bestSpan, sourceSpan } from "../src/ask/reader.js";
import { passages, search, quickAnswer } from "../src/ask/search.js";
import { searchableSources } from "../src/ask/sources.js";

test("extract only whole source words and honor a stronger no-answer score", () => {
  const input = {
    tokens: ["[CLS]", "where", "[SEP]", "in", "mon", "##treal", ".", "[SEP]"],
    token_type_ids: [0, 0, 0, 1, 1, 1, 1, 1],
  };
  const start = [1, 100, 0, 0, 7, 9, 0, 0];
  const end = [1, 100, 0, 0, 8, 6, 0, 100];
  const result = bestSpan(input, start, end);
  assert.deepEqual(result, { i: 4, j: 5, margin: 11 });
  const text = "In  Montréal.";
  const span = sourceSpan(text, input, result);
  assert.equal(text.slice(span.start, span.end), "Montréal");
  assert.equal(sourceSpan("In Seattle.", input, result), null);
  start[0] = 30;
  assert.equal(bestSpan(input, start, end), null);
});

test("an omitted deadline stays searchable without changing report risk counts", () => {
  const text = "Fees apply.\nWe may terminate your account for repeated policy violations.\nDeadline: 15 days.";
  const clauses = [{ clause: text.split("\n")[1], label: "unfair" }];
  const sources = searchableSources(text, clauses);
  assert.equal(sources[0].label, "unfair");
  assert.equal(sources[2].label, undefined);
  assert.deepEqual(sources.map(s => text.slice(s.range.start, s.range.end)), [clauses[0].clause, "Fees apply.", "Deadline: 15 days."]);
  assert.match(quickAnswer("What is this document about?", clauses).message, /1 analyzed, 1 flagged/);
});

const encode = async () => [1];
test("answer ranges survive whitespace and long passage windows", async () => {
  const text = "content  ".repeat(240) + "closed in July";
  const vectors = passages(text).map(() => [0.7]);
  const read = async (_, chunk) => chunk.endsWith("July")
    ? { start: chunk.length - 4, end: chunk.length, margin: 9 } : null;
  const result = await search("When did it close?", encode, [text], [vectors], undefined, async () => read);
  assert.equal(text.slice(result.highlight.start, result.highlight.end), "July");
});

test("an ambiguous follow-up cannot import a time limit from another topic", async () => {
  const docs = ["We keep your data for 90 days.", "Refunds are allowed within 14 days."];
  const read = async (_, text) => {
    assert.equal(text, docs[0]);
    return { start: 22, end: 29, margin: 10 };
  };
  const result = await search("How long?", encode, docs, [[[0.1]], [[0.9]]], 0, async () => read);
  assert.deepEqual(result.indices, [0]);
  assert.equal(docs[0].slice(result.highlight.start, result.highlight.end), "90 days");
});

test("avoid a misleading yes/no fragment, keep citations on reader failure", async () => {
  const docs = ["We never sell personal data to outside companies."];
  let calls = 0;
  const unavailable = async () => { calls++; throw new Error("offline"); };
  const ask = q => search(q, encode, docs, [[[0.9]]], undefined, unavailable);
  assert.deepEqual((await ask("Can they sell my data?")).indices, [0]);
  assert.equal(calls, 0);
  const fallback = await ask("Who can sell personal data?");
  assert.equal(calls, 1);
  assert.deepEqual(fallback.indices, [0]);
  assert.match(fallback.message, /unavailable/);
});

test("do not promote weak or incompatible spans to highlighted answers", async () => {
  const docs = ["Disputes must be resolved informally."];
  const ask = (question, margin) => search(question, encode, docs, [[[0.8]]], undefined,
    async () => async () => ({ start: 26, end: 36, margin }));
  assert.equal((await ask("How are disputes resolved?", 1)).highlight, undefined);
  assert.equal((await ask("Where are disputes resolved?", 9)).highlight, undefined);
});
