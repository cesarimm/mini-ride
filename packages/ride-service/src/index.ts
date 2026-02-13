import Fastify from "fastify";
import { v4 as uuidv4 } from "uuid";
import {
  env,
  createLogger,
  createBroker,
  getDb,
  runMigrations,
  RoutingKeys,
  Ride,
  CoordsSchema,
} from "@mini-uber/shared";
import { z } from "zod";

const log = createLogger("ride-service");
const app = Fastify({ logger: false });

const CreateRideBody = z.object({
  riderId: z.string().min(1),
  pickup: CoordsSchema,
});

async function main() {
  runMigrations();
  const db = getDb();
  const broker = await createBroker();

  // ── POST /rides ──────────────────────────────────────────────────────────
  app.post("/rides", async (req, reply) => {
    const parsed = CreateRideBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    const { riderId, pickup } = parsed.data;
    const rideId = uuidv4();
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO rides (id, rider_id, pickup_lat, pickup_lng, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'MATCHING', ?, ?)`,
    ).run(rideId, riderId, pickup.lat, pickup.lng, now, now);

    log.info(`Ride created: ${rideId} for rider=${riderId}`);

    await broker.publish(RoutingKeys.RIDE_REQUESTED, {
      rideId,
      riderId,
      pickup,
    });

    return reply.status(201).send({ rideId, status: "MATCHING" });
  });

  // ── GET /rides/:rideId ───────────────────────────────────────────────────
  app.get<{ Params: { rideId: string } }>("/rides/:rideId", async (req, reply) => {
    const ride = db
      .prepare("SELECT * FROM rides WHERE id = ?")
      .get(req.params.rideId) as Ride | undefined;

    if (!ride) return reply.status(404).send({ error: "Ride not found" });
    return ride;
  });

  // ── PATCH /rides/:rideId (internal – used by matching-service) ───────────
  app.patch<{ Params: { rideId: string } }>("/rides/:rideId", async (req, reply) => {
    const body = req.body as { status?: string; driverId?: string };
    const now = new Date().toISOString();

    if (body.status && body.driverId) {
      db.prepare(
        "UPDATE rides SET status = ?, driver_id = ?, updated_at = ? WHERE id = ?",
      ).run(body.status, body.driverId, now, req.params.rideId);
    } else if (body.status) {
      db.prepare(
        "UPDATE rides SET status = ?, updated_at = ? WHERE id = ?",
      ).run(body.status, now, req.params.rideId);
    }

    log.info(`Ride ${req.params.rideId} updated: ${JSON.stringify(body)}`);
    return { ok: true };
  });

  await app.listen({ port: env.RIDE_SERVICE_PORT, host: "0.0.0.0" });
  log.info(`Listening on port ${env.RIDE_SERVICE_PORT}`);

  const shutdown = async () => {
    await broker.close();
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  log.error("Fatal:", err);
  process.exit(1);
});
