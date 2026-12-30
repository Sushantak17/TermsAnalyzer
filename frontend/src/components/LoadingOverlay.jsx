export default function LoadingOverlay({ step }) {
  return (
    <div className="loading-overlay fade-in" role="status">
      <div className="loading-dots">
        <span className="loading-dot" />
        <span className="loading-dot" />
        <span className="loading-dot" />
      </div>
      <div className="loading-label">{step}…</div>
    </div>
  );
}
