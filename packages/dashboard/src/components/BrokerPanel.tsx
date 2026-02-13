import React, { useState, useEffect, useRef, useCallback } from "react";
import { getBrokerStats } from "../api";
import { addEvent } from "../state/eventLog";

interface QueueStats {
  name: string;
  messages_ready: number;
  messages_unacked: number;
  consumers: number;
  publish_rate: number;
  deliver_rate: number;
}

interface BrokerData {
  queues: QueueStats[];
  fetched_at: string;
}

export default function BrokerPanel() {
  const [data, setData] = useState<BrokerData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [interval, setIntervalVal] = useState(3);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const doFetch = useCallback(async () => {
    setLoading(true);
    try {
      const { data: raw, status } = await getBrokerStats();
      if (status >= 400) {
        const err = raw as Record<string, unknown>;
        setError(err.error as string ?? `HTTP ${status}`);
        setData(null);
      } else {
        const d = raw as BrokerData;
        setData(d);
        setError(null);
        addEvent({
          source: "BROKER",
          type: "event",
          payload: d,
        });
      }
    } catch (e) {
      setError((e as Error).message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (autoRefresh) {
      doFetch();
      timerRef.current = setInterval(doFetch, interval * 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [autoRefresh, interval, doFetch]);

  return (
    <section className="panel panel-full">
      <div className="broker-header">
        <h2>🐇 Broker (RabbitMQ)</h2>
        <div className="broker-controls">
          <button className="btn btn-blue btn-small" onClick={doFetch} disabled={loading}>
            {loading ? "Loading…" : "Refresh"}
          </button>
          <label className="broker-auto">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            Auto
          </label>
          <select
            value={interval}
            onChange={(e) => setIntervalVal(Number(e.target.value))}
            disabled={!autoRefresh}
          >
            <option value={2}>2s</option>
            <option value={3}>3s</option>
            <option value={5}>5s</option>
          </select>
          {data && (
            <span className="broker-fetched">
              Last: {new Date(data.fetched_at).toLocaleTimeString()}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="broker-error">
          ⚠️ {error}
          <br />
          <small>
            Make sure <code>DEBUG_ROUTES=true</code> is set in <code>.env</code> and
            RabbitMQ Management is running on port 15672.
          </small>
        </div>
      )}

      {data && data.queues.length > 0 && (
        <table className="log-table">
          <thead>
            <tr>
              <th>Queue</th>
              <th>Ready</th>
              <th>Unacked</th>
              <th>Consumers</th>
              <th>Pub rate</th>
              <th>Deliver rate</th>
            </tr>
          </thead>
          <tbody>
            {data.queues.map((q) => (
              <tr key={q.name}>
                <td className="log-mono">{q.name}</td>
                <td className={q.messages_ready > 0 ? "highlight-yellow" : ""}>
                  {q.messages_ready}
                </td>
                <td className={q.messages_unacked > 0 ? "highlight-red" : ""}>
                  {q.messages_unacked}
                </td>
                <td>{q.consumers}</td>
                <td>{q.publish_rate}/s</td>
                <td>{q.deliver_rate}/s</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {data && data.queues.length === 0 && (
        <p className="broker-empty">No relevant queues found. Start the backend services first.</p>
      )}
    </section>
  );
}
