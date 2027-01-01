import test from "node:test";
import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { createReport } from "../src/browser/pdf.js";
import { report } from "../src/browser/analysis.js";

test("the PDF preserves every clause, separates scores and paginates long text", async () => {
  const clauses = Array.from({ length: 136 }, (_, i) => ({
    clause: `Section ${i + 1} covers your right to request a copy of your data.\u2060`,
    label: "fair", category: "General", risk_score: 1, confidence: 0.97,
  }));
  Object.assign(clauses[23], {
    label: "unfair", risk_score: 5, confidence: 0.886,
    explanations: [{ company: "Example", category: "Privacy", similarity: 0.259,
      explanation: "A different policy discusses how data is collected." }],
  });
  clauses[50].clause += " A lengthy provision.".repeat(500) + " End of provision.";
  const data = report(clauses.map(c => c.clause).join(" "), clauses, clauses.length);
  const blob = createReport(data);
  assert.equal(blob.type, "application/pdf");
  const task = getDocument({ data: new Uint8Array(await blob.arrayBuffer()), useSystemFonts: true });
  try {
    const doc = await task.promise;
    assert.ok(doc.numPages > 1);
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const { items } = await page.getTextContent();
      const text = items.map(item => item.str).join(" ").replace(/\s+/g, " ");
      assert.ok(text.includes(`Page ${i} of ${doc.numPages}`));
      pages.push(text);
    }
    const all = pages.join(" ");
    assert.deepEqual([...all.matchAll(/Clause (\d+) \//g)].map(m => Number(m[1])), clauses.map((_, i) => i + 1));
    assert.match(all, /Clause 24 .*?89% model confidence .*?26% similarity/);
    assert.match(all, /End of provision\./);
    assert.match(all, /Section 136 covers your right/);
    assert.doesNotMatch(all, /undefined|NaN|\u2060/);
  } finally {
    await task.destroy();
  }
});
