import React, { useState } from "react";
import {
  setDriverOnline,
  setDriverOffline,
  updateDriverLocation,
} from "../api";

interface DriverState {
  id: string;
  status: "offline" | "online" | "busy";
  lat: string;
  lng: string;
  lastUpdate: string | null;
  loading: boolean;
}

const DEFAULT_DRIVERS: DriverState[] = [
  { id: "d1", status: "offline", lat: "19.4326", lng: "-99.1332", lastUpdate: null, loading: false },
  { id: "d2", status: "offline", lat: "19.4350", lng: "-99.1400", lastUpdate: null, loading: false },
  { id: "d3", status: "offline", lat: "19.4280", lng: "-99.1250", lastUpdate: null, loading: false },
];

export default function DriversPanel() {
  const [drivers, setDrivers] = useState<DriverState[]>(DEFAULT_DRIVERS);

  const update = (id: string, patch: Partial<DriverState>) =>
    setDrivers((prev) =>
      prev.map((d) => (d.id === id ? { ...d, ...patch } : d)),
    );

  const handleOnline = async (d: DriverState) => {
    update(d.id, { loading: true });
    try {
      await setDriverOnline(d.id);
      update(d.id, { status: "online", loading: false, lastUpdate: new Date().toLocaleTimeString() });
    } catch {
      update(d.id, { loading: false });
    }
  };

  const handleOffline = async (d: DriverState) => {
    update(d.id, { loading: true });
    try {
      await setDriverOffline(d.id);
      update(d.id, { status: "offline", loading: false, lastUpdate: new Date().toLocaleTimeString() });
    } catch {
      update(d.id, { loading: false });
    }
  };

  const handleLocation = async (d: DriverState) => {
    const lat = parseFloat(d.lat);
    const lng = parseFloat(d.lng);
    if (isNaN(lat) || isNaN(lng)) return;
    update(d.id, { loading: true });
    try {
      await updateDriverLocation(d.id, { lat, lng });
      update(d.id, { loading: false, lastUpdate: new Date().toLocaleTimeString() });
    } catch {
      update(d.id, { loading: false });
    }
  };

  return (
    <section className="panel">
      <h2>🚗 Drivers</h2>
      <div className="drivers-grid">
        {drivers.map((d) => (
          <div key={d.id} className="driver-card">
            <div className="driver-header">
              <strong>{d.id}</strong>
              <span className={`badge badge-${d.status}`}>{d.status}</span>
            </div>

            <div className="driver-actions">
              <button
                className="btn btn-green"
                disabled={d.loading || d.status === "online"}
                onClick={() => handleOnline(d)}
              >
                Online
              </button>
              <button
                className="btn btn-red"
                disabled={d.loading || d.status === "offline"}
                onClick={() => handleOffline(d)}
              >
                Offline
              </button>
            </div>

            <div className="driver-location">
              <label>
                Lat
                <input
                  type="text"
                  value={d.lat}
                  onChange={(e) => update(d.id, { lat: e.target.value })}
                />
              </label>
              <label>
                Lng
                <input
                  type="text"
                  value={d.lng}
                  onChange={(e) => update(d.id, { lng: e.target.value })}
                />
              </label>
              <button
                className="btn btn-blue"
                disabled={d.loading || d.status === "offline"}
                onClick={() => handleLocation(d)}
              >
                📍 Send
              </button>
            </div>

            {d.lastUpdate && (
              <div className="driver-meta">Last: {d.lastUpdate}</div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
