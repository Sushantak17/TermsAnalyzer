import { jsPDF } from "jspdf";

const ink = "#202239";
const muted = "#555C73";
const accent = "#5845C9";
const line = "#DADDEB";
const labels = {
  fair: ["Fair", "#076B55"],
  potentially_unfair: ["Potentially Unfair", "#895009"],
  unfair: ["Clearly Unfair", "#AB2D43"],
};

// Web pages can contain invisible break hints that Helvetica renders as stray glyphs.
const clean = value => String(value ?? "").replace(/[\u00ad\u200b\u2060\ufeff]/g, "")
  .replace(/\s+/g, " ").trim();
const percent = value => (value * 100).toFixed(0) + "%";

export function createReport({ summary, summary_text, clauses, readability, sample }) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  pdf.setProperties({ title: "TermsAnalyzer | Clause analysis" });
  const left = 18, right = 192, bottom = 274;
  const width = right - left;
  let y;

  function font(size, bold = false, color = ink) {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
  }

  function page() {
    if (y !== undefined) pdf.addPage();
    font(12, true, accent);
    pdf.text("TermsAnalyzer", left, 15);
    font(9, false, muted);
    pdf.text(sample ? "SAMPLE REPORT" : "CLAUSE ANALYSIS", right, 15, { align: "right" });
    pdf.setDrawColor(line).line(left, 20, right, 20);
    y = 30;
  }

  function wrap(text, size, indent = 0) {
    font(size);
    return pdf.splitTextToSize(clean(text), width - indent);
  }

  function lines(rows, size, step, indent = 0, color = ink) {
    for (const row of rows) {
      if (y > bottom) page();
      font(size, false, color);
      pdf.text(row, left + indent, y);
      y += step;
    }
  }

  page();
  font(22, true);
  pdf.text("Analysis report", left, y + 3);
  font(12, true, accent);
  pdf.text(`${summary.overall_risk}   /   ${summary.average_risk_score} of 5`, right, y + 2, { align: "right" });
  y += 10;
  pdf.setFillColor("#F4F3FD").roundedRect(left, y, width, 21, 2, 2, "F");
  const counts = [["Total clauses", ink, clauses.length],
    ...Object.entries(labels).map(([key, label]) => [...label, summary.breakdown[key] || 0])];
  counts.forEach(([name, color, count], i) => {
    const x = left + 5 + i * width / counts.length;
    font(15, true, color);
    pdf.text(String(count), x, y + 9);
    font(9, false, muted);
    pdf.text(name, x, y + 16);
  });
  y += 30;
  lines(wrap(summary_text, 10.5), 10.5, 5.2);
  y += 2;
  const { grade_level, level, word_count, reading_ease } = readability;
  lines(wrap(`Reading level   ${level}   /   Grade ${grade_level}   /   Reading ease ${reading_ease}   /   ${word_count} words`, 10), 10, 5, 0, muted);
  y += 5;
  font(12, true, accent);
  pdf.text("How to read the scores", left, y);
  y += 6;
  lines(wrap("Model confidence shows how strongly the model favors a fairness label. Company examples below each clause are shown for comparison. Similarity measures how closely each example relates to the clause. Low scores can indicate different topics. Neither score measures legal risk.", 10), 10, 5, 0, muted);
  y += 6;

  for (const [i, item] of clauses.entries()) {
    const body = wrap(item.clause, 10.5);
    const examples = (item.explanations ?? []).map(match => wrap(
      `${match.company}  /  ${match.category}  /  ${percent(match.similarity)} similarity   -   ${match.explanation || match.similar_clause || ""}`, 9, 4
    ));
    // Keep ordinary clauses with their examples. Long clauses may span pages.
    const height = 10 + body.length * 5.1 + examples.reduce((sum, rows) => sum + rows.length * 4.3 + 1.5, 0);
    if (y + Math.min(height, bottom - 30) > bottom) page();
    const [label, color] = labels[item.label];
    const topic = item.category && item.category !== "General" ? "  /  " + clean(item.category) : "";
    pdf.setDrawColor(line).line(left, y - 5, right, y - 5);
    font(10, true, color);
    pdf.text(`Clause ${i + 1}   /   ${label}${topic}`, left, y + 1);
    font(9, false, muted);
    pdf.text(percent(item.confidence) + " model confidence", right, y + 1, { align: "right" });
    y += 8;
    lines(body, 10.5, 5.1);
    if (examples.length) {
      y += 1.5;
      for (const rows of examples) {
        lines(rows, 9, 4.3, 4, muted);
        y += 1.5;
      }
    }
    y += 8;
  }

  const total = pdf.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    pdf.setPage(i);
    pdf.setDrawColor(line).line(left, 281, right, 281);
    font(8.5, false, muted);
    pdf.text("Automated review only. Check the original wording and seek legal advice when needed.", left, 287);
    pdf.text(`Page ${i} of ${total}`, right, 287, { align: "right" });
  }
  return pdf.output("blob");
}
