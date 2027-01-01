import "./App.css";
import { MessagesSquare, ShieldCheck, FileDown } from "lucide-react";
import Hero from "./components/Hero";
import InputPanel from "./components/InputPanel";
import LoadingOverlay from "./components/LoadingOverlay";
import AnalysisResults from "./components/AnalysisResults";
import Footer from "./components/Footer";
import { useAnalyze } from "./hooks/useAnalyze";

export default function App() {
  const { reportId, data, loading, error, step, runAnalysis } = useAnalyze();

  return (
    <div className="app">
      <Hero />
      <main className="main">
        <InputPanel onAnalyze={runAnalysis} loading={loading} />
        {!data && !loading && !error && (
          <div className="benefits">
            <span><ShieldCheck /> Clause risk ratings</span>
            <span><MessagesSquare /> Q&amp;A with citations</span>
            <span><FileDown /> PDF reports</span>
          </div>
        )}
        {loading && <LoadingOverlay step={step} />}
        {error && (
          <div className="error-banner fade-in">
            <strong>Error:</strong> {error}
          </div>
        )}
        {data && !loading && <AnalysisResults key={reportId} data={data} />}
      </main>
      <Footer />
    </div>
  );
}
