import React, { useState, useEffect, useMemo } from "react";
import {
  subscribe,
  getEntries,
  clearEntries,
  type LogEntry,
} from "../state/eventLog";

export default function LiveEventLog() {
  const [entries, setEntries] = useState<LogEntry[]>(getEntries());
  const [filterRideId, setFilterRideId] = useState("");
  const [filterSource, setFilterSource] = useState<string>("");
  const [filterRoutingKey, setFilterRoutingKey] = useState("");
  const [filterText, setFilterText] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    return subscribe(setEntries);
  }, []);

  const filtered = useMemo(() => {
    return entries.filter((e) => {
      if (filterRideId && e.rideId !== filterRideId) return false;
      if (filterSource && e.source !== filterSource) return false;
      if (filterRoutingKey && !(e.routingKey ?? "").includes(filterRoutingKey))
        return false;
      if (filterText) {
        const json = JSON.stringify(e.payload).toLowerCase();
        if (!json.includes(filterText.toLowerCase())) return false;
      }
      return true;
    });
  }, [entries, filterRideId, filterSource, filterRoutingKey, filterText]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const sourceColor = (s: string) => {
    switch (s) {
      case "HTTP": return "var(--blue)";
      case "SSE": return "var(--green)";
      case "BROKER": return "var(--yellow)";
      default: return "var(--text)";
    }
  };

  return (
    <section className="panel panel-full">
      <div className="log-header">
        <h2>📋 Live Event Log</h2>
        <span className="log-count">{filtered.length} / {entries.length}</span>
        <button className="btn btn-small btn-red" onClick={clearEntries}>
          Clear
        </button>
      </div>

      <div className="log-filters">
        <input
          placeholder="Filter rideId…"
          value={filterRideId}
          onChange={(e) => setFilterRideId(e.target.value)}
        />
        <select value={filterSource} onChange={(e) => setFilterSource(e.target.value)}>
          <option value="">All sources</option>
          <option value="HTTP">HTTP</option>
          <option value="SSE">SSE</option>
          <option value="BROKER">BROKER</option>
        </select>
        <input
          placeholder="Routing key / event…"
          value={filterRoutingKey}
          onChange={(e) => setFilterRoutingKey(e.target.value)}
        />
        <input
          placeholder="Search payload…"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
        />
      </div>

      <div className="log-table-wrap">
        <table className="log-table">
          <thead>
            <tr>
              <th>Time</th>
              <th>Source</th>
              <th>Type</th>
              <th>Ride ID</th>
              <th>Routing Key</th>
              <th>Payload</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={6} className="log-empty">
                  No events yet. Interact with the panels above to generate traffic.
                </td>
              </tr>
            )}
            {filtered.map((e) => {
              const payloadStr = JSON.stringify(e.payload, null, 2);
              const isLong = payloadStr.length > 80;
              const expanded = expandedIds.has(e.id);
              return (
                <tr key={e.id}>
                  <td className="log-time">
                    {new Date(e.time).toLocaleTimeString()}
                  </td>
                  <td>
                    <span className="badge" style={{ background: sourceColor(e.source) }}>
                      {e.source}
                    </span>
                  </td>
                  <td>{e.type}</td>
                  <td className="log-mono">{e.rideId ?? "—"}</td>
                  <td className="log-mono">{e.routingKey ?? "—"}</td>
                  <td className="log-payload">
                    {isLong && !expanded ? (
                      <span
                        className="log-payload-collapsed"
                        onClick={() => toggleExpand(e.id)}
                        title="Click to expand"
                      >
                        {payloadStr.slice(0, 80)}…
                      </span>
                    ) : (
                      <pre
                        className="log-payload-expanded"
                        onClick={() => isLong && toggleExpand(e.id)}
                      >
                        {payloadStr}
                      </pre>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
