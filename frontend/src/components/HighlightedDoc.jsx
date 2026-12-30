const LABELS = {
  fair: "Fair",
  potentially_unfair: "Potentially Unfair",
  unfair: "Clearly Unfair",
};

export default function HighlightedDoc({ rawText, clauses }) {
  if (!rawText) return null;

  // Treat imported content as plain text, including any embedded HTML.
  const highlighted = [];
  let cursor = 0;
  for (const item of clauses) {
    const start = rawText.indexOf(item.clause, cursor);
    if (start < 0) continue;
    highlighted.push(rawText.slice(cursor, start));
    highlighted.push(item.label === "fair" ? item.clause : (
      <mark key={start} className={`hl-${item.label}`} title={LABELS[item.label]}>{item.clause}</mark>
    ));
    cursor = start + item.clause.length;
  }
  highlighted.push(rawText.slice(cursor));

  return (
    <div className="card fade-up">
      <div className="section-title">
        <span className="section-icon"><HighlightIcon /></span>
        Document Highlighting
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
