import { addEvent, type EventSource as EvtSource } from "../state/eventLog";

const BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";
const DEBUG_TOKEN = import.meta.env.VITE_DEBUG_TOKEN || "";

// ── Helper: tracked fetch ────────────────────────────────────────────────────

async function trackedFetch(
  endpoint: string,
  init?: RequestInit,
): Promise<{ data: unknown; status: number }> {
  const url = `${BASE}${endpoint}`;
  const start = performance.now();

  addEvent({
    source: "HTTP",
    type: "request",
    payload: {
      method: init?.method ?? "GET",
      url: endpoint,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    },
  });

  try {
    const headers: Record<string, string> = {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(DEBUG_TOKEN ? { "X-Debug-Token": DEBUG_TOKEN } : {}),
    };

    const res = await fetch(url, {
      ...init,
      headers: {
        ...headers,
        ...(init?.headers ?? {}),
      },
    });
    const latency = Math.round(performance.now() - start);
    let data: unknown;
    const ct = res.headers.get("content-type") ?? "";
    if (ct.includes("application/json")) {
      data = await res.json();
    } else {
      data = await res.text();
    }

    const rideId = extractRideId(data);

    addEvent({
      source: "HTTP",
      type: "response",
      rideId,
      payload: { status: res.status, latency: `${latency}ms`, url: endpoint, data },
    });

    return { data, status: res.status };
  } catch (err) {
    const latency = Math.round(performance.now() - start);
    addEvent({
      source: "HTTP",
      type: "response",
      payload: {
        status: 0,
        latency: `${latency}ms`,
        url: endpoint,
        error: (err as Error).message,
      },
    });
    throw err;
  }
}

function extractRideId(data: unknown): string | undefined {
  if (data && typeof data === "object" && "rideId" in data) return (data as Record<string, unknown>).rideId as string;
  if (data && typeof data === "object" && "id" in data) return (data as Record<string, unknown>).id as string;
  return undefined;
}

// ── Public API functions ─────────────────────────────────────────────────────

export async function setDriverOnline(driverId: string) {
  return trackedFetch(`/drivers/${driverId}/online`, { method: "POST" });
}

export async function setDriverOffline(driverId: string) {
  return trackedFetch(`/drivers/${driverId}/offline`, { method: "POST" });
}

export async function updateDriverLocation(
  driverId: string,
  coords: { lat: number; lng: number },
) {
  return trackedFetch(`/drivers/${driverId}/location`, {
    method: "POST",
    body: JSON.stringify(coords),
  });
}

export async function createRide(payload: {
  riderId: string;
  pickup: { lat: number; lng: number };
}) {
  return trackedFetch("/rides", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function getRide(rideId: string) {
  return trackedFetch(`/rides/${rideId}`);
}

export async function getBrokerStats() {
  return trackedFetch("/debug/broker");
}

// ── SSE ──────────────────────────────────────────────────────────────────────

let currentSSE: EventSource | null = null;

export type SSEStatus = "disconnected" | "connected" | "reconnecting";

export function openRideStream(
  rideId: string,
  onEvent: (event: string, data: unknown) => void,
  onStatusChange: (status: SSEStatus) => void,
): void {
  closeRideStream();

  const url = `${BASE}/rides/${rideId}/stream`;
  const es = new EventSource(url);
  currentSSE = es;

  es.onopen = () => {
    onStatusChange("connected");
  };

  // Named events: connected, ride.requested, ride.assigned, ride.failed, error
  const eventNames = [
    "connected",
    "ride.requested",
    "ride.assigned",
    "ride.failed",
    "error",
  ];

  for (const name of eventNames) {
    es.addEventListener(name, (ev: MessageEvent) => {
      let parsed: unknown;
      try {
        parsed = JSON.parse(ev.data);
      } catch {
        parsed = ev.data;
      }

      addEvent({
        source: "SSE",
        type: "event",
        rideId,
        routingKey: name,
        payload: parsed,
      });

      onEvent(name, parsed);
    });
  }

  // Fallback for unnamed events
  es.onmessage = (ev: MessageEvent) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(ev.data);
    } catch {
      parsed = ev.data;
    }

    addEvent({
      source: "SSE",
      type: "event",
      rideId,
      payload: parsed,
    });

    onEvent("message", parsed);
  };

  es.onerror = () => {
    if (es.readyState === EventSource.CONNECTING) {
      onStatusChange("reconnecting");
    } else if (es.readyState === EventSource.CLOSED) {
      onStatusChange("disconnected");
    }
  };
}

export function closeRideStream(): void {
  if (currentSSE) {
    currentSSE.close();
    currentSSE = null;
  }
}
