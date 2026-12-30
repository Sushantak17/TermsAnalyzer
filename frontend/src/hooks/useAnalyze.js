import { useState } from "react";
import { ReaderAvailable } from "../browser/urls";
import { analyzeText, analyzeUrl, analyzePdf } from "../api/analyze";

export function useAnalyze() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [step, setStep] = useState("");

  async function runAnalysis(type, input) {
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
      if (e instanceof ReaderAvailable) return e.message;
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return { data, loading, error, step, runAnalysis };
}
