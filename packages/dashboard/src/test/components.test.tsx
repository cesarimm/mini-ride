import React from "react";
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { clearEntries } from "../state/eventLog";

// Mock fetch globally before importing components
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  });
}

// Import components after mocking
import DriversPanel from "../components/DriversPanel";
import RidePanel from "../components/RidePanel";
import LiveEventLog from "../components/LiveEventLog";
import BrokerPanel from "../components/BrokerPanel";
import App from "../App";

beforeEach(() => {
  clearEntries();
  mockFetch.mockReset();
});

// ── DriversPanel ─────────────────────────────────────────────────────────────

describe("DriversPanel", () => {
  it("renders 3 default drivers (d1, d2, d3)", () => {
    render(<DriversPanel />);

    expect(screen.getByText("d1")).toBeInTheDocument();
    expect(screen.getByText("d2")).toBeInTheDocument();
    expect(screen.getByText("d3")).toBeInTheDocument();
  });

  it("renders Online and Offline buttons for each driver", () => {
    render(<DriversPanel />);

    const onlineBtns = screen.getAllByRole("button", { name: /online/i });
    const offlineBtns = screen.getAllByRole("button", { name: /offline/i });
    expect(onlineBtns.length).toBe(3);
    expect(offlineBtns.length).toBe(3);
  });

  it("renders Send button for each driver", () => {
    render(<DriversPanel />);

    const sendBtns = screen.getAllByRole("button", { name: /send/i });
    expect(sendBtns.length).toBe(3);
  });

  it("renders lat/lng inputs with default values", () => {
    render(<DriversPanel />);

    const latInputs = screen.getAllByDisplayValue("19.4326");
    expect(latInputs.length).toBeGreaterThanOrEqual(1);
  });

  it("calls setDriverOnline on Online button click", async () => {
    mockFetch.mockReturnValue(jsonResponse({ ok: true, status: "online" }));
    const user = userEvent.setup();

    render(<DriversPanel />);

    const onlineBtns = screen.getAllByRole("button", { name: /^online$/i });
    await user.click(onlineBtns[0]);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, opts] = mockFetch.mock.calls[0];
    expect(url).toContain("/drivers/d1/online");
    expect(opts.method).toBe("POST");
  });

  it("calls setDriverOffline on Offline button click after going online", async () => {
    mockFetch.mockReturnValue(jsonResponse({ ok: true, status: "online" }));
    const user = userEvent.setup();

    render(<DriversPanel />);

    // First go online
    const onlineBtns = screen.getAllByRole("button", { name: /^online$/i });
    await user.click(onlineBtns[0]);

    // Now offline should be clickable
    mockFetch.mockReturnValue(jsonResponse({ ok: true, status: "offline" }));
    const offlineBtns = screen.getAllByRole("button", { name: /^offline$/i });
    await user.click(offlineBtns[0]);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [url] = mockFetch.mock.calls[1];
    expect(url).toContain("/drivers/d1/offline");
  });

  it("sends location on Send button click after going online", async () => {
    mockFetch.mockReturnValue(jsonResponse({ ok: true, status: "online" }));
    const user = userEvent.setup();

    render(<DriversPanel />);

    // Go online first
    const onlineBtns = screen.getAllByRole("button", { name: /^online$/i });
    await user.click(onlineBtns[0]);

    // Send location
    mockFetch.mockReturnValue(jsonResponse({ ok: true }));
    const sendBtns = screen.getAllByRole("button", { name: /send/i });
    await user.click(sendBtns[0]);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const [url, opts] = mockFetch.mock.calls[1];
    expect(url).toContain("/drivers/d1/location");
    expect(opts.method).toBe("POST");
    const body = JSON.parse(opts.body);
    expect(body).toHaveProperty("lat");
    expect(body).toHaveProperty("lng");
  });
});

// ── RidePanel ────────────────────────────────────────────────────────────────

describe("RidePanel", () => {
  it("renders rider ID input with default value", () => {
    render(<RidePanel />);

    expect(screen.getByDisplayValue("rider-1")).toBeInTheDocument();
  });

  it("renders Request Ride button", () => {
    render(<RidePanel />);

    expect(screen.getByRole("button", { name: /request ride/i })).toBeInTheDocument();
  });

  it("renders SSE controls", () => {
    render(<RidePanel />);

    expect(screen.getByRole("button", { name: /open sse/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close sse/i })).toBeInTheDocument();
  });

  it("creates a ride on Request Ride click", async () => {
    const rideData = { id: "ride-abc", status: "MATCHING", rider_id: "rider-1" };
    mockFetch.mockReturnValue(jsonResponse(rideData, 200));
    const user = userEvent.setup();

    render(<RidePanel />);

    await user.click(screen.getByRole("button", { name: /request ride/i }));

    expect(mockFetch).toHaveBeenCalled();
    const [url, opts] = mockFetch.mock.calls[0];
    expect(url).toContain("/rides");
    expect(opts.method).toBe("POST");

    // Should display ride ID and status
    expect(await screen.findByText("ride-abc")).toBeInTheDocument();
    expect(await screen.findByText("MATCHING")).toBeInTheDocument();
  });

  it("shows disconnected SSE indicator by default", () => {
    render(<RidePanel />);

    expect(screen.getByText("disconnected")).toBeInTheDocument();
  });
});

// ── LiveEventLog ─────────────────────────────────────────────────────────────

describe("LiveEventLog", () => {
  it("renders with empty state message", () => {
    render(<LiveEventLog />);

    expect(screen.getByText(/no events yet/i)).toBeInTheDocument();
  });

  it("renders filter inputs", () => {
    render(<LiveEventLog />);

    expect(screen.getByPlaceholderText(/filter rideid/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/routing key/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/search payload/i)).toBeInTheDocument();
  });

  it("renders source filter dropdown", () => {
    render(<LiveEventLog />);

    const select = screen.getByRole("combobox");
    expect(select).toBeInTheDocument();
    expect(within(select).getByText("All sources")).toBeInTheDocument();
  });

  it("renders Clear button", () => {
    render(<LiveEventLog />);

    expect(screen.getByRole("button", { name: /clear/i })).toBeInTheDocument();
  });

  it("renders table headers", () => {
    render(<LiveEventLog />);

    expect(screen.getByText("Time")).toBeInTheDocument();
    expect(screen.getByText("Source")).toBeInTheDocument();
    expect(screen.getByText("Type")).toBeInTheDocument();
    expect(screen.getByText("Ride ID")).toBeInTheDocument();
    expect(screen.getByText("Routing Key")).toBeInTheDocument();
    expect(screen.getByText("Payload")).toBeInTheDocument();
  });
});

// ── BrokerPanel ──────────────────────────────────────────────────────────────

describe("BrokerPanel", () => {
  it("renders with Refresh button", () => {
    render(<BrokerPanel />);

    expect(screen.getByRole("button", { name: /refresh/i })).toBeInTheDocument();
  });

  it("renders auto-refresh checkbox", () => {
    render(<BrokerPanel />);

    expect(screen.getByRole("checkbox")).toBeInTheDocument();
  });

  it("fetches broker stats on Refresh click", async () => {
    const stats = {
      queues: [
        { name: "notification.q", messages_ready: 0, messages_unacked: 0, consumers: 1, publish_rate: 0, deliver_rate: 0 },
      ],
      fetched_at: "2026-01-01T00:00:00Z",
    };
    mockFetch.mockReturnValue(jsonResponse(stats));
    const user = userEvent.setup();

    render(<BrokerPanel />);

    await user.click(screen.getByRole("button", { name: /refresh/i }));

    expect(mockFetch).toHaveBeenCalled();
    const [url] = mockFetch.mock.calls[0];
    expect(url).toContain("/debug/broker");

    // Should display queue name
    expect(await screen.findByText("notification.q")).toBeInTheDocument();
  });

  it("shows error message when broker is unavailable", async () => {
    mockFetch.mockReturnValue(jsonResponse({ error: "Failed to fetch broker stats" }, 500));
    const user = userEvent.setup();

    render(<BrokerPanel />);

    await user.click(screen.getByRole("button", { name: /refresh/i }));

    expect(await screen.findByText(/failed to fetch broker stats/i)).toBeInTheDocument();
  });
});

// ── App (full dashboard) ─────────────────────────────────────────────────────

describe("App", () => {
  it("renders the main title", () => {
    render(<App />);

    expect(screen.getByText("Mini-Uber Dashboard")).toBeInTheDocument();
  });

  it("renders all 4 sections", () => {
    render(<App />);

    // Drivers panel
    expect(screen.getByText(/drivers/i)).toBeInTheDocument();
    // Ride panel
    expect(screen.getByText(/ride request/i)).toBeInTheDocument();
    // Event log
    expect(screen.getByText(/live event log/i)).toBeInTheDocument();
    // Broker
    expect(screen.getByText(/broker \(rabbitmq\)/i)).toBeInTheDocument();
  });

  it("renders subtitle", () => {
    render(<App />);

    expect(screen.getByText(/dev observability/i)).toBeInTheDocument();
  });
});
