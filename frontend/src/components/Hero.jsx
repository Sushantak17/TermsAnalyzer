import { FileCheck2, Puzzle, ArrowUpRight } from "lucide-react";

export default function Hero() {
  return (
    <>
      <header className="masthead">
        <div className="brand"><span><FileCheck2 size={22} /></span>TermsAnalyzer</div>
        <a className="extension-link" target="_blank" rel="noreferrer"
          href="https://github.com/Sushantak17/TermsAnalyzer/releases/latest">
          <Puzzle size={16} /> Chrome extension <ArrowUpRight size={15} />
        </a>
      </header>
      <div className="hero">
        <h1>Understand the <em>fine print.
          <svg aria-hidden="true" viewBox="0 0 240 16" preserveAspectRatio="none">
            <path d="M3 13Q109 -2 237 9Q122 7 3 16Z" fill="currentColor" />
          </svg>
        </em></h1>
        <p>Spot risky clauses, ask questions, and check the original wording<br className="wide" /> in terms of service and privacy policies.</p>
      </div>
    </>
  );
}
