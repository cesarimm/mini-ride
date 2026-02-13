import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  addEvent,
  getEntries,
  clearEntries,
  subscribe,
} from "../state/eventLog";

beforeEach(() => {
  clearEntries();
});

describe("eventLog store", () => {
  it("starts empty", () => {
    expect(getEntries()).toHaveLength(0);
  });

  it("adds an event with auto-generated id and time", () => {
    addEvent({ source: "HTTP", type: "request", payload: { url: "/test" } });

    const entries = getEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe(1);
    expect(entries[0].source).toBe("HTTP");
    expect(entries[0].type).toBe("request");
    expect(entries[0].payload).toEqual({ url: "/test" });
    expect(entries[0].time).toBeTruthy();
  });

  it("adds events in reverse chronological order (newest first)", () => {
    addEvent({ source: "HTTP", type: "request", payload: "first" });
    addEvent({ source: "SSE", type: "event", payload: "second" });

    const entries = getEntries();
    expect(entries).toHaveLength(2);
    expect(entries[0].source).toBe("SSE"); // newest
    expect(entries[1].source).toBe("HTTP"); // oldest
  });

  it("preserves optional rideId and routingKey", () => {
    addEvent({
      source: "SSE",
      type: "event",
      rideId: "ride-123",
      routingKey: "ride.assigned",
      payload: { driverId: "d1" },
    });

    const entry = getEntries()[0];
    expect(entry.rideId).toBe("ride-123");
    expect(entry.routingKey).toBe("ride.assigned");
  });

  it("clearEntries resets everything", () => {
    addEvent({ source: "HTTP", type: "request", payload: {} });
    addEvent({ source: "HTTP", type: "response", payload: {} });
    expect(getEntries()).toHaveLength(2);

    clearEntries();
    expect(getEntries()).toHaveLength(0);
  });

  it("caps at MAX_ENTRIES (500)", () => {
    for (let i = 0; i < 510; i++) {
      addEvent({ source: "HTTP", type: "request", payload: i });
    }
    expect(getEntries()).toHaveLength(500);
  });

  it("notifies subscribers on addEvent", () => {
    const listener = vi.fn();
    const unsub = subscribe(listener);

    addEvent({ source: "HTTP", type: "request", payload: "test" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith(expect.arrayContaining([
      expect.objectContaining({ source: "HTTP", payload: "test" }),
    ]));

    unsub();
  });

  it("unsubscribe stops notifications", () => {
    const listener = vi.fn();
    const unsub = subscribe(listener);

    addEvent({ source: "HTTP", type: "request", payload: "a" });
    expect(listener).toHaveBeenCalledTimes(1);

    unsub();
    addEvent({ source: "HTTP", type: "request", payload: "b" });
    expect(listener).toHaveBeenCalledTimes(1); // still 1
  });

  it("notifies subscribers on clearEntries", () => {
    addEvent({ source: "HTTP", type: "request", payload: {} });

    const listener = vi.fn();
    const unsub = subscribe(listener);

    clearEntries();
    expect(listener).toHaveBeenCalledWith([]);

    unsub();
  });
});
