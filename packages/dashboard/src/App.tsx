import React from "react";
import DriversPanel from "./components/DriversPanel";
import RidePanel from "./components/RidePanel";
import LiveEventLog from "./components/LiveEventLog";
import BrokerPanel from "./components/BrokerPanel";

export default function App() {
  return (
    <div className="app">
      <header className="app-header">
        <h1>Mini-Uber Dashboard</h1>
        <span className="app-subtitle">Dev Observability &amp; Simulation</span>
      </header>

      <div className="dashboard">
        <div className="dashboard-top">
          <DriversPanel />
          <RidePanel />
        </div>

        <LiveEventLog />
        <BrokerPanel />
      </div>
    </div>
  );
}
