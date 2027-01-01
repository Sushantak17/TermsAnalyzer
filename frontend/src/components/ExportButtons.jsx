import { useEffect, useState } from "react";
import { FileDown } from "lucide-react";
import { createReport } from "../browser/pdf";

export default function ExportButtons({ data }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  // Keep the download in the click gesture, even offline or after a redeploy.
  function downloadPdf() {
    setError("");
    try {
      const href = url || URL.createObjectURL(createReport(data));
      setUrl(href);
      const link = document.createElement("a");
      link.href = href;
      link.download = "termsanalyzer_report.pdf";
      document.body.append(link);
      link.click();
      link.remove();
    } catch {
      setError("The browser couldn’t save this report. Keep a copy of your text and try a fresh tab.");
    }
  }

  return (
    <div className="export-buttons">
      <button className="btn-primary" onClick={downloadPdf} style={{ flex: 1 }}>
        <FileDown size={18} />
        Download PDF Report
      </button>
      {url && <p className="analysis-note" role="status">
        If the download didn’t start, <a href={url} target="_blank" rel="noopener noreferrer">open the PDF</a> and save it.
      </p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
