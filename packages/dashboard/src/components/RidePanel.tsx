import React, { useState, useRef, useCallback, useEffect } from "react";
import {
  createRide,
  getRide,
  openRideStream,
  closeRideStream,
  type SSEStatus,
} from "../api";

export default function RidePanel() {
  const [riderId, setRiderId] = useState("rider-1");
  const [pickupLat, setPickupLat] = useState("19.4326");
  const [pickupLng, setPickupLng] = useState("-99.1332");
  const [rideId, setRideId] = useState<string | null>(null);
  const [rideStatus, setRideStatus] = useState<string | null>(null);
  const [sseStatus, setSseStatus] = useState<SSEStatus>("disconnected");
  const [loading, setLoading] = useState(false);
  const [sseEvents, setSseEvents] = useState<Array<{ event: string; data: unknown }>>([]);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopPolling = () => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  };

  const pollRide = useCallback(
    (id: string) => {
      stopPolling();
      pollingRef.current = setInterval(async () => {
        try {
          const { data } = await getRide(id);
          const d = data as Record<string, unknown>;
          setRideStatus(d.status as string);
          if (d.status !== "MATCHING") stopPolling();
        } catch {
          /* ignore */
        }
      }, 2000);
    },
    [],
  );

  const handleRequestRide = async () => {
    const lat = parseFloat(pickupLat);
    const lng = parseFloat(pickupLng);
    if (isNaN(lat) || isNaN(lng) || !riderId) return;

    setLoading(true);
    setSseEvents([]);
    try {
      const { data } = await createRide({ riderId, pickup: { lat, lng } });
      const d = data as Record<string, unknown>;
      const id = (d.rideId ?? d.id) as string;
      setRideId(id);
      setRideStatus(d.status as string);
      // Start polling while MATCHING
      if (d.status === "MATCHING") pollRide(id);
    } catch {
      /* logged via event log */
    } finally {
      setLoading(false);
    }
  };

  const handleOpenSSE = () => {
    if (!rideId) return;
    setSseEvents([]);
    openRideStream(
      rideId,
      (event, data) => {
        setSseEvents((prev) => [...prev, { event, data }]);
        // Update ride status from SSE events
        if (event === "ride.assigned") setRideStatus("ASSIGNED");
        if (event === "ride.failed") setRideStatus("FAILED");
      },
      (status) => setSseStatus(status),
    );
    setSseStatus("connected");
  };

  const handleCloseSSE = () => {
    closeRideStream();
    setSseStatus("disconnected");
  };

  useEffect(() => {
    return () => {
      stopPolling();
      closeRideStream();
    };
  }, []);

  const statusColor =
    rideStatus === "ASSIGNED"
      ? "var(--green)"
      : rideStatus === "FAILED"
        ? "var(--red)"
        : rideStatus === "MATCHING"
          ? "var(--yellow)"
          : "var(--text-dim)";

  return (
    <section className="panel">
      <h2>🧑 Ride Request</h2>

      <div className="ride-form">
        <label>
          Rider ID
          <input value={riderId} onChange={(e) => setRiderId(e.target.value)} />
        </label>
        <label>
          Pickup Lat
          <input value={pickupLat} onChange={(e) => setPickupLat(e.target.value)} />
        </label>
        <label>
          Pickup Lng
          <input value={pickupLng} onChange={(e) => setPickupLng(e.target.value)} />
        </label>
        <button className="btn btn-blue" onClick={handleRequestRide} disabled={loading}>
          {loading ? "Requesting…" : "Request Ride"}
        </button>
      </div>

      {rideId && (
        <div className="ride-result">
          <div>
            <strong>Ride ID:</strong> <code>{rideId}</code>
          </div>
          <div>
            <strong>Status:</strong>{" "}
            <span style={{ color: statusColor, fontWeight: 700 }}>{rideStatus}</span>
          </div>
        </div>
      )}

      <div className="sse-controls">
        <h3>SSE Stream</h3>
        <div className="sse-buttons">
          <button
            className="btn btn-green"
            onClick={handleOpenSSE}
            disabled={!rideId || sseStatus === "connected"}
          >
            Open SSE
          </button>
          <button
            className="btn btn-red"
            onClick={handleCloseSSE}
            disabled={sseStatus === "disconnected"}
          >
            Close SSE
          </button>
          <span className={`sse-indicator sse-${sseStatus}`}>{sseStatus}</span>
        </div>

        {sseEvents.length > 0 && (
          <div className="sse-events">
            {sseEvents.map((ev, i) => (
              <div key={i} className="sse-event-item">
                <span className="sse-event-name">{ev.event}</span>
                <code>{JSON.stringify(ev.data)}</code>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
