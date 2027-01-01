import { useState } from "react";
import { analyzeText, analyzeUrl, analyzePdf } from "../api/analyze";

export function useAnalyze() {
  const [reportId, setReportId] = useState(0);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [step, setStep] = useState("");

  async function runAnalysis(type, input) {
    setReportId(id => id + 1);
    setLoading(true);
    setError(null);
    setData(null);
    setStep("Analyzing document");
    try {
      if (type === "sample") {
        setData(input);
      } else if (import.meta.env.MODE === "pages") {
        const { analyze } = await import("../browser/client");
        setData(await analyze(type, input, setStep));
      } else {
        setData(await ({ text: analyzeText, url: analyzeUrl, pdf: analyzePdf })[type](input));
      }
    } catch (e) {
      setError({ message: e.message, documentUrl: e.documentUrl });
    } finally {
      setLoading(false);
    }
  }

  return { reportId, data, loading, error, step, runAnalysis, clearError: () => setError(null) };
}
