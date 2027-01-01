import { useEffect, useState } from "react";
import { api } from "../api";
import { orderedDrawKeys } from "../drawMeta";
import ResultCard from "../components/ResultCard";

export default function Results() {
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const latest = await api.getResults();
        if (active) { setResults(latest); setError(null); }
      } catch (e) {
        if (active) setError(e.message);
      }
    };
    load();
    // Refresh the visible results automatically without requiring visitors
    // to reload the page. The backend independently refreshes the source feed.
    const timer = window.setInterval(load, 60_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const draws = results?.draws || {};
  const keys = orderedDrawKeys(draws);

  return (
    <div className="page">
      <header className="page__header">
        <h1>UK49s Results</h1>
        {results?.updatedAt && (
          <p className="page__updated">
            Last updated: {new Date(results.updatedAt).toLocaleString()}
            {results.source === "manual" && " (manually set)"}
          </p>
        )}
      </header>

      {error && <p className="error">{error}</p>}

      <div className="results-grid">
        {keys.length === 0 && !error && <p>Loading results…</p>}
        {keys.map((key) => (
          <ResultCard key={key} drawKey={key} draw={draws[key]} />
        ))}
      </div>
    </div>
  );
}
