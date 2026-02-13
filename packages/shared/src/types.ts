import { z } from "zod";

// ── Coordinates ──────────────────────────────────────────────────────────────

export const CoordsSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Coords = z.infer<typeof CoordsSchema>;

// ── Driver Events ────────────────────────────────────────────────────────────

export const DriverLocationUpdatedSchema = z.object({
  driverId: z.string().min(1),
  lat: z.number(),
  lng: z.number(),
  ts: z.number(),
});
export type DriverLocationUpdated = z.infer<typeof DriverLocationUpdatedSchema>;

export const DriverStatusChangedSchema = z.object({
  driverId: z.string().min(1),
  status: z.enum(["online", "offline", "busy"]),
});
export type DriverStatusChanged = z.infer<typeof DriverStatusChangedSchema>;

// ── Ride Events ──────────────────────────────────────────────────────────────

export const RideRequestedSchema = z.object({
  rideId: z.string().min(1),
  riderId: z.string().min(1),
  pickup: CoordsSchema,
});
export type RideRequested = z.infer<typeof RideRequestedSchema>;

export const RideAssignedSchema = z.object({
  rideId: z.string().min(1),
  driverId: z.string().min(1),
  etaSeconds: z.number(),
});
export type RideAssigned = z.infer<typeof RideAssignedSchema>;

export const RideFailedSchema = z.object({
  rideId: z.string().min(1),
  reason: z.string(),
});
export type RideFailed = z.infer<typeof RideFailedSchema>;

// ── Ride Model (SQLite) ─────────────────────────────────────────────────────

export type RideStatus = "MATCHING" | "ASSIGNED" | "FAILED" | "CANCELLED";

export interface Ride {
  id: string;
  rider_id: string;
  pickup_lat: number;
  pickup_lng: number;
  status: RideStatus;
  driver_id: string | null;
  created_at: string;
  updated_at: string;
}

// ── Routing Keys ─────────────────────────────────────────────────────────────

export const RoutingKeys = {
  DRIVER_LOCATION_UPDATED: "driver.location.updated",
  DRIVER_STATUS_CHANGED: "driver.status.changed",
  RIDE_REQUESTED: "ride.requested",
  RIDE_ASSIGNED: "ride.assigned",
  RIDE_FAILED: "ride.failed",
} as const;

export const EXCHANGE_NAME = "uber.events";
