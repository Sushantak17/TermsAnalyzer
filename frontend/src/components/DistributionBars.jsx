import { useEffect, useState } from "react";

const BARS = [
  { key: "fair", label: "Fair", color: "#08795D", gradient: "linear-gradient(90deg, #08795D, #30b99a)" },
  { key: "potentially_unfair", label: "Pot. Unfair", color: "#945409", gradient: "linear-gradient(90deg, #945409, #ecad4b)" },
  { key: "unfair", label: "Unfair", color: "#be3448", gradient: "linear-gradient(90deg, #be3448, #ed6c7d)" },
];

export default function DistributionBars({ summary }) {
  const [animated, setAnimated] = useState(false);
  const bd = summary.breakdown || {};
  const total = Math.max(summary.total_clauses, 1);

  useEffect(() => {
    const t = setTimeout(() => setAnimated(true), 200);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="dist-bars">
      {BARS.map(({ key, label, color, gradient }, i) => {
        const count = bd[key] || 0;
        const pct = (count / total) * 100;
        return (
          <div className="dist-row slide-right" key={key} style={{ animationDelay: `${i * 0.1}s` }}>
            <span className="dist-label" style={{ color }}>{label}</span>
            <div className="dist-track">
              <div
                className="dist-fill"
                style={{
                  width: animated ? `${pct}%` : "0%",
                  background: gradient,
                  transition: "width 1s cubic-bezier(0.4,0,0.2,1)",
                }}
              />
            </div>
            <span className="dist-count" style={{ color }}>{count}</span>
          </div>
        );
      })}
    </div>
  );
}
