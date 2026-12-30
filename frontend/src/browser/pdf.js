import { jsPDF } from "jspdf";

export function createReport(data) {
  const pdf = new jsPDF();
  let y = 22;
  function paragraph(text, size, bold = false) {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(...(bold ? [9, 104, 124] : [30, 41, 59]));
    for (const line of pdf.splitTextToSize(text, 170)) {
      if (y > 275) {
        pdf.addPage();
        y = 22;
      }
      pdf.text(line, 20, y);
      y += size * 0.48;
    }
    y += 3;
  }
  paragraph("TermsAnalyzer", 23, true);
  paragraph(`${data.summary.overall_risk}  |  ${data.clauses.length} clauses  |  Reading grade ${data.readability.grade_level}`, 12, true);
  paragraph(data.summary_text, 11);
  paragraph("Automated assessment for information only. This is not legal advice.", 10);
  for (const [i, item] of data.clauses.entries()) {
    if (y > 251) {
      pdf.addPage();
      y = 22;
    }
    paragraph(`${i + 1}. ${item.label.replaceAll("_", " ")}  |  ${Math.round(item.confidence * 100)}% confidence`, 12, true);
    paragraph(item.clause, 11);
    for (const match of item.explanations) paragraph(`${match.company} (${match.category}) - ${match.explanation}`, 9);
  }
  return pdf.output("blob");
}
