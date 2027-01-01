import { useState, useRef } from "react";
import { AlignLeft, Link2, FileUp, ArrowRight, FileText, LockKeyhole } from "lucide-react";

import sample from "../browser/sample.json";

const pages = import.meta.env.MODE === "pages";
const TABS = [
  { id: "text", label: "Paste Text", icon: AlignLeft },
  { id: "url", label: "Enter URL", icon: Link2 },
  { id: "pdf", label: "Upload PDF", icon: FileUp },
];

export default function InputPanel({ onAnalyze, loading, importError, clearError }) {
  const [activeTab, setActiveTab] = useState("text");
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [pdfFile, setPdfFile] = useState(null);
  const fileRef = useRef(null);
  const textRef = useRef(null);

  const handleSubmit = () => {
    if (loading) return;
    if (activeTab === "text" && text.trim()) onAnalyze("text", text);
    else if (activeTab === "url" && url.trim()) onAnalyze("url", url);
    else if (activeTab === "pdf" && pdfFile) onAnalyze("pdf", pdfFile);
  };

  const wordCount = text.match(/\S+/g)?.length || 0;
  const canSubmit =
    (activeTab === "text" && text.trim()) ||
    (activeTab === "url" && url.trim()) ||
    (activeTab === "pdf" && pdfFile);

  return (
    <section className="card input-panel" aria-label="Analyze a Document">
      <div className="input-header">
        <div className="input-tabs">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                className={`input-tab ${activeTab === tab.id ? "active" : ""}`}
                aria-pressed={activeTab === tab.id}
                disabled={loading}
                onClick={() => { clearError(); setActiveTab(tab.id); }}
              >
                <Icon size={15} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {pages && (
          <button className="sample-link" disabled={loading} onClick={() => {
            setActiveTab("text");
            setText(sample.raw_text);
            onAnalyze("sample", sample);
          }}><FileText size={15} /> View sample report</button>
        )}
      </div>
      <div className="input-body">
        {activeTab === "text" && (
          <div className="writing-area">
            <textarea
              className="input-textarea"
              ref={textRef}
              aria-label="Document text"
              rows={6}
              placeholder="Paste your terms of service or privacy policy here…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <div className="word-count">{wordCount.toLocaleString()} {wordCount === 1 ? "word" : "words"}</div>
          </div>
        )}
        {activeTab === "url" && (
          <input
            className="input-field"
            type="url"
            aria-label="Public document URL"
            placeholder="https://example.com/terms-of-service"
            value={url}
            disabled={loading}
            aria-describedby={pages ? "analysis-note" : undefined}
            onChange={e => { clearError(); setUrl(e.target.value); }}
          />
        )}
        {activeTab === "pdf" && (
          <div
            className={`input-dropzone ${pdfFile ? "has-file" : ""}`}
            role="button" tabIndex={0}
            onKeyDown={event => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                fileRef.current?.click();
              }
            }}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files[0];
              if (f?.type === "application/pdf") setPdfFile(f);
            }}
          >
            <FileUp size={32} className="dropzone-icon" />
            {pdfFile ? (
              <span className="dropzone-filename">{pdfFile.name}</span>
            ) : (
              <span className="dropzone-text">
                Drop a PDF here or click to browse
              </span>
            )}
            <input
              ref={fileRef}
              type="file"
              accept=".pdf"
              hidden
              onChange={(e) => setPdfFile(e.target.files[0] || null)}
            />
          </div>
        )}

        <div className="input-footer">
          {pages && (
            <div id="analysis-note" className="analysis-note">
              <LockKeyhole size={15} /><span>
              {activeTab === "url"
                ? "Use public HTTPS links only. If direct access fails, we automatically send eligible URLs to Jina Reader to retrieve the text. For private links, use Paste Text."
                : <><strong>Analysis stays on your device</strong><br />First use downloads up to 150 MB.</>}
              </span>
            </div>
          )}
          <button
            className={`btn-primary ${!canSubmit || loading ? "disabled" : ""}`}
            onClick={handleSubmit}
            disabled={!canSubmit || loading}
          >
            {loading ? "Analyzing..." : "Analyze Document"}
            {!loading && <ArrowRight size={18} />}
          </button>
        </div>
      </div>
      {activeTab === "url" && importError && (
        <div className="error-banner import-error" role="alert">
          <strong>URL import stopped</strong>
          <p>{importError.message}</p>
          <div>
            <a href={importError.documentUrl} target="_blank" rel="noopener noreferrer">Open original page ↗</a>
            <button onClick={() => {
              clearError();
              setActiveTab("text");
              requestAnimationFrame(() => textRef.current?.focus());
            }}>Switch to Paste Text</button>
          </div>
        </div>
      )}
    </section>
  );
}
