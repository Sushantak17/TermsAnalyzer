import { locateClauses } from "../ask/sources";
import { useEffect, useRef } from "react";
const LABELS = {
  fair: "Fair",
  potentially_unfair: "Potentially Unfair",
  unfair: "Clearly Unfair",
};

export default function HighlightedDoc({ rawText, clauses, citation, onBack }) {
  const target = useRef(null);
  useEffect(() => {
    target.current?.scrollIntoView({ block: "center" });
    target.current?.focus({ preventScroll: true });
  }, [citation]);
  if (!rawText) return null;

  // Treat imported content as plain text, including any embedded HTML.
  const highlighted = [];
  const ranges = locateClauses(rawText, clauses);
  const extra = citation !== null && typeof citation === "object";
  let cursor = 0;
  function appendGap(end) {
    if (extra && citation.start >= cursor && citation.end <= end) {
      highlighted.push(rawText.slice(cursor, citation.start),
        <mark key={citation.start} tabIndex={-1} ref={target} className="source-match">
          {rawText.slice(citation.start, citation.end)}
        </mark>);
      cursor = citation.end;
    }
    highlighted.push(rawText.slice(cursor, end));
  }
  for (const [index, item] of clauses.entries()) {
    if (!ranges[index]) continue;
    const { start, end } = ranges[index];
    const quote = rawText.slice(start, end);
    appendGap(start);
    highlighted.push(index === citation ?
      <mark key={start} tabIndex={-1} ref={target} className="source-match">{quote}</mark>
      : item.label === "fair" ? quote : (
      <mark key={start} className={`hl-${item.label}`} title={LABELS[item.label]}>{quote}</mark>
    ));
    cursor = end;
  }
  appendGap(rawText.length);

  return (
    <div className="card fade-up">
      <div className="section-title">
        <span className="section-icon"><HighlightIcon /></span>
        {citation === null ? "Document Highlighting" : <>{extra ? "Document text" : `Clause ${citation + 1}`}
          <button className="back-chat" onClick={onBack}>Back to chat</button></>}
      </div>
      <div className="highlight-box" style={{ whiteSpace: "pre-wrap" }}>{highlighted}</div>
    </div>
  );
}

function HighlightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="m9 11-6 6v3h9l3-3" /><path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
    </svg>
  );
}
