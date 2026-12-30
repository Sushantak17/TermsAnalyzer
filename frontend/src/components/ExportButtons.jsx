import { useState } from "react";
import { FileDown } from "lucide-react";
import { downloadPdfReport } from "../api/analyze";

export default function ExportButtons({ data }) {
  const [error, setError] = useState("");
  async function downloadPdf() {
    setError("");
    try {
      const blob = import.meta.env.MODE === "pages"
        ? (await import("../browser/pdf")).createReport(data)
        : await downloadPdfReport(data);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "termsanalyzer_report.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    } catch {
      setError("Could not generate your PDF. Please try again.");
    }
  }

  return (
    <div className="export-buttons">
      <button className="btn-primary" onClick={downloadPdf} style={{ flex: 1 }}>
        <FileDown size={18} />
        Download PDF Report
      </button>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
