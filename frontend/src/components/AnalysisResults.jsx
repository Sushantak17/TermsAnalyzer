import { useState, useRef, useEffect, useCallback } from "react";
import { BarChart3, List, Download, Eye, MessagesSquare } from "lucide-react";
import AskDocument from "./AskDocument";
import RiskBanner from "./RiskBanner";
import StatGrid from "./StatGrid";
import DonutChart from "./DonutChart";
import DistributionBars from "./DistributionBars";
import ReadabilityGauge from "./ReadabilityGauge";
import SummaryText from "./SummaryText";
import HighlightedDoc from "./HighlightedDoc";
import KeyFindings from "./KeyFindings";
import ClauseList from "./ClauseList";
import ExportButtons from "./ExportButtons";

const TABS = [
  { id: "overview", label: "Overview", Icon: BarChart3 },
  { id: "document", label: "Document", Icon: Eye },
  { id: "clauses", label: "Clauses", Icon: List },
  { id: "ask", label: "Ask AI", Icon: MessagesSquare },
  { id: "export", label: "Export", Icon: Download },
];

export default function AnalysisResults({ data }) {
  const [activeTab, setActiveTab] = useState("overview");
  const [citation, setCitation] = useState(null);
  const showSource = useCallback(index => {
    setCitation(index);
    setActiveTab("document");
  }, []);
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [data]);

  return (
    <div ref={ref} className="results fade-up">
      {data.sample && <p className="analysis-note">Saved sample report · Edit the text above and select Analyze Document to run the model.</p>}
      {data.source && <p className="analysis-note">
        {data.source} · {data.raw_text.length.toLocaleString()} characters. Open Document to review the imported text.
        {data.source === "Jina Reader · formatted text"
          ? "The HTML import failed. Formatting changes can affect clause counts and risk scores."
          : "The page in your browser may differ."}
      </p>}
      <div className="results-tabs">
        {TABS.map((tab) => {
          const Icon = tab.Icon;
          if ((tab.id === "document" || tab.id === "ask") && !data.raw_text) return null;
          return (
            <button
              key={tab.id}
              className={`results-tab ${activeTab === tab.id ? "active" : ""}`}
              aria-pressed={activeTab === tab.id}
              onClick={() => { setCitation(null); setActiveTab(tab.id); }}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="results-panel">
        {activeTab === "overview" && (
          <>
            <div className="card fade-in">
              <div className="section-title">
                <span className="section-icon"><BarChart3 size={16} /></span>
                Analysis Results
              </div>
              <RiskBanner risk={data.summary.overall_risk} />
              <StatGrid summary={data.summary} />
              <div className="chart-row">
                <DonutChart summary={data.summary} />
                <DistributionBars summary={data.summary} />
              </div>
              <ReadabilityGauge readability={data.readability} />
              <SummaryText text={data.summary_text} />
            </div>
            <KeyFindings clauses={data.clauses} />
          </>
        )}

        {activeTab === "document" && data.raw_text && (
          <HighlightedDoc rawText={data.raw_text} clauses={data.clauses} citation={citation}
            onBack={() => setActiveTab("ask")} />
        )}

        {activeTab === "clauses" && (
          <ClauseList clauses={data.clauses} />
        )}

        {data.raw_text && <AskDocument clauses={data.clauses} active={activeTab === "ask"} showSource={showSource} />}

        {activeTab === "export" && (
          <div className="card fade-in">
            <div className="section-title">
              <span className="section-icon"><Download size={16} /></span>
              Export Report
            </div>
            <p style={{ color: "var(--text-secondary)", marginBottom: "1.2rem", fontSize: "0.9rem" }}>
              Save the summary, readability scores, every clause and its reference examples. Your browser creates the PDF on this device.
            </p>
            <ExportButtons data={data} />
          </div>
        )}
      </div>
    </div>
  );
}
