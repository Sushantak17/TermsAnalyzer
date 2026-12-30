import test from "node:test";
import assert from "node:assert/strict";
import { classify, matches, report, segment } from "../src/browser/analysis.js";

test("merge a short lead-in and drop empty input", () => {
  assert.deepEqual(segment(" \n").clauses, []);
  const text = "Your rights. You can request your data at any time.";
  assert.deepEqual(segment(text).clauses, [text]);
});

test("stable softmax and risk mapping", () => {
  assert.deepEqual(classify([1000, 0, 1]), { label: "fair", risk_score: 1, confidence: 1 });
  assert.equal(classify([-2, 3, 1]).risk_score, 3);
  assert.equal(classify([-5, 0, 3]).risk_score, 5);
});

test("rank normalized reference vectors and cap results at three", () => {
  const refs = ["A", "B", "C", "D"].map(company => ({ company }));
  const result = matches([0, 1], [0,-1, 0,1, 1,0, 0.6,0.8], refs);
  assert.deepEqual(result.map(x => x.company), ["B", "D", "C"]);
});

test("risk thresholds match the Python summary", () => {
  for (const [scores, level] of [
    [[1, 1, 1, 3], "Low Risk"], [[1, 3], "Medium Risk"],
    [[1, 5], "High Risk"], [[3, 5], "Very High Risk"],
  ]) {
    const rows = scores.map(score => ({ risk_score: score, category: "General",
      label: ({1: "fair", 3: "potentially_unfair", 5: "unfair"})[score] }));
    const result = report("You may request your personal data at any time.", rows, 1);
    assert.equal(result.summary.overall_risk, level);
    assert.equal(result.readability.word_count, 9);
  }
});
