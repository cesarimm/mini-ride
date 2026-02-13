import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";
import { clearEntries, getEntries } from "../state/eventLog";

// Mock global fetch
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// We need to import AFTER stubbing fetch
const api = await import("../api");

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    json: () => Promise.resolve(data),
    text: () => Promise.resolve(JSON.stringify(data)),
  });
}

beforeEach(() => {
  clearEntries();
  mockFetch.mockReset();
});

describe("API wrapper", () => {
  describe("setDriverOnline", () => {
    it("calls POST /drivers/:id/online and logs to event log", async () => {
      mockFetch.mockReturnValue(jsonResponse({ ok: true, status: "online" }));

      const result = await api.setDriverOnline("d1");

      expect(mockFetch).toHaveBeenCalledTimes(1);
      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe("http://localhost:3000/drivers/d1/online");
      expect(opts.method).toBe("POST");

      expect(result.data).toEqual({ ok: true, status: "online" });
      expect(result.status).toBe(200);

      // Should have logged request + response
      const entries = getEntries();
      expect(entries.length).toBe(2);
      expect(entries.find((e) => e.type === "request")).toBeTruthy();
      expect(entries.find((e) => e.type === "response")).toBeTruthy();
    });
  });

  describe("setDriverOffline", () => {
    it("calls POST /drivers/:id/offline", async () => {
      mockFetch.mockReturnValue(jsonResponse({ ok: true, status: "offline" }));

      const result = await api.setDriverOffline("d2");

      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe("http://localhost:3000/drivers/d2/offline");
      expect(opts.method).toBe("POST");
      expect(result.data).toEqual({ ok: true, status: "offline" });
    });
  });

  describe("updateDriverLocation", () => {
    it("calls POST /drivers/:id/location with coords body", async () => {
      mockFetch.mockReturnValue(jsonResponse({ ok: true }));

      await api.updateDriverLocation("d1", { lat: 19.43, lng: -99.13 });

      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe("http://localhost:3000/drivers/d1/location");
      expect(opts.method).toBe("POST");
      expect(JSON.parse(opts.body)).toEqual({ lat: 19.43, lng: -99.13 });
    });
  });

  describe("createRide", () => {
    it("calls POST /rides with riderId and pickup", async () => {
      const rideResponse = {
        id: "ride-abc",
        rider_id: "rider-1",
        status: "MATCHING",
      };
      mockFetch.mockReturnValue(jsonResponse(rideResponse, 201));

      const result = await api.createRide({
        riderId: "rider-1",
        pickup: { lat: 19.43, lng: -99.13 },
      });

      const [url, opts] = mockFetch.mock.calls[0];
      expect(url).toBe("http://localhost:3000/rides");
      expect(opts.method).toBe("POST");
      expect(JSON.parse(opts.body)).toEqual({
        riderId: "rider-1",
        pickup: { lat: 19.43, lng: -99.13 },
      });
      expect(result.data).toEqual(rideResponse);
    });
  });

  describe("getRide", () => {
    it("calls GET /rides/:id", async () => {
      const ride = { id: "ride-abc", status: "ASSIGNED", driver_id: "d1" };
      mockFetch.mockReturnValue(jsonResponse(ride));

      const result = await api.getRide("ride-abc");

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe("http://localhost:3000/rides/ride-abc");
      expect(result.data).toEqual(ride);
    });
  });

  describe("getBrokerStats", () => {
    it("calls GET /debug/broker", async () => {
      const stats = {
        queues: [{ name: "notification.q", messages_ready: 0, consumers: 1 }],
        fetched_at: "2026-01-01T00:00:00Z",
      };
      mockFetch.mockReturnValue(jsonResponse(stats));

      const result = await api.getBrokerStats();

      const [url] = mockFetch.mock.calls[0];
      expect(url).toBe("http://localhost:3000/debug/broker");
      expect(result.data).toEqual(stats);
    });
  });

  describe("error handling", () => {
    it("logs error to event log when fetch throws", async () => {
      mockFetch.mockRejectedValue(new Error("Network error"));

      await expect(api.setDriverOnline("d1")).rejects.toThrow("Network error");

      const entries = getEntries();
      const errorEntry = entries.find(
        (e) => e.type === "response" && (e.payload as Record<string, unknown>).error,
      );
      expect(errorEntry).toBeTruthy();
      expect((errorEntry!.payload as Record<string, unknown>).status).toBe(0);
    });
  });
});

describe("SSE functions", () => {
  it("openRideStream creates EventSource and closeRideStream closes it", () => {
    const mockClose = vi.fn();
    const mockAddEventListener = vi.fn();
    let constructedUrl = "";

    class MockEventSource {
      close = mockClose;
      addEventListener = mockAddEventListener;
      onopen: ((ev: Event) => void) | null = null;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      onerror: (() => void) | null = null;
      readyState = 1;
      static CONNECTING = 0;
      static OPEN = 1;
      static CLOSED = 2;
      constructor(url: string) {
        constructedUrl = url;
      }
    }
    vi.stubGlobal("EventSource", MockEventSource);

    const onEvent = vi.fn();
    const onStatusChange = vi.fn();

    api.openRideStream("ride-123", onEvent, onStatusChange);

    expect(constructedUrl).toBe("http://localhost:3000/rides/ride-123/stream");

    // Should have registered named event listeners
    expect(mockAddEventListener).toHaveBeenCalled();
    const eventNames = mockAddEventListener.mock.calls.map((c: unknown[]) => c[0]);
    expect(eventNames).toContain("connected");
    expect(eventNames).toContain("ride.assigned");
    expect(eventNames).toContain("ride.failed");

    // Close
    api.closeRideStream();
    expect(mockClose).toHaveBeenCalled();

    vi.unstubAllGlobals();
    vi.stubGlobal("fetch", mockFetch);
  });
});
