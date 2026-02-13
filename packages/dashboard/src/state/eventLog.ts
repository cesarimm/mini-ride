// ── Event Log State (simple pub/sub store) ──────────────────────────────────

export type EventSource = "HTTP" | "SSE" | "BROKER";
export type EventType = "request" | "response" | "event";

export interface LogEntry {
  id: number;
  time: string;
  source: EventSource;
  type: EventType;
  rideId?: string;
  routingKey?: string;
  payload: unknown;
}

type Listener = (entries: LogEntry[]) => void;

let nextId = 1;
let entries: LogEntry[] = [];
const listeners: Set<Listener> = new Set();

const MAX_ENTRIES = 500;

export function addEvent(
  partial: Omit<LogEntry, "id" | "time">,
): void {
  const entry: LogEntry = {
    ...partial,
    id: nextId++,
    time: new Date().toISOString(),
  };
  entries = [entry, ...entries].slice(0, MAX_ENTRIES);
  for (const fn of listeners) fn(entries);
}

export function getEntries(): LogEntry[] {
  return entries;
}

export function clearEntries(): void {
  entries = [];
  nextId = 1;
  for (const fn of listeners) fn(entries);
}

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
