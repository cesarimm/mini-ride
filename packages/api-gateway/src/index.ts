import Fastify from "fastify";
import cors from "@fastify/cors";
import {
  env,
  createLogger,
  createBroker,
  RoutingKeys,
  CoordsSchema,
} from "@mini-uber/shared";
import { z } from "zod";
import http from "http";

const log = createLogger("api-gateway");
const app = Fastify({ logger: false });

const LocationBody = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const CreateRideBody = z.object({
  riderId: z.string().min(1),
  pickup: CoordsSchema,
});

async function main() {
  await app.register(cors, { origin: true });

  const broker = await createBroker();

  // ── POST /drivers/:driverId/location ─────────────────────────────────────
  app.post<{ Params: { driverId: string } }>(
    "/drivers/:driverId/location",
    async (req, reply) => {
      const parsed = LocationBody.safeParse(req.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: parsed.error.flatten() });
      }
      const { driverId } = req.params;
      await broker.publish(RoutingKeys.DRIVER_LOCATION_UPDATED, {
        driverId,
        lat: parsed.data.lat,
        lng: parsed.data.lng,
        ts: Date.now(),
      });
      return { ok: true };
    },
  );

  // ── POST /drivers/:driverId/online ───────────────────────────────────────
  app.post<{ Params: { driverId: string } }>(
    "/drivers/:driverId/online",
    async (req, _reply) => {
      const { driverId } = req.params;
      await broker.publish(RoutingKeys.DRIVER_STATUS_CHANGED, {
        driverId,
        status: "online",
      });
      return { ok: true, status: "online" };
    },
  );

  // ── POST /drivers/:driverId/offline ──────────────────────────────────────
  app.post<{ Params: { driverId: string } }>(
    "/drivers/:driverId/offline",
    async (req, _reply) => {
      const { driverId } = req.params;
      await broker.publish(RoutingKeys.DRIVER_STATUS_CHANGED, {
        driverId,
        status: "offline",
      });
      return { ok: true, status: "offline" };
    },
  );

  // ── POST /rides ──────────────────────────────────────────────────────────
  app.post("/rides", async (req, reply) => {
    const parsed = CreateRideBody.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }

    // Forward to ride-service
    const response = await fetch(`${env.RIDE_SERVICE_URL}/rides`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(parsed.data),
    });
    const data = await response.json();
    return reply.status(response.status).send(data);
  });

  // ── GET /rides/:rideId ───────────────────────────────────────────────────
  app.get<{ Params: { rideId: string } }>(
    "/rides/:rideId",
    async (req, reply) => {
      const response = await fetch(
        `${env.RIDE_SERVICE_URL}/rides/${req.params.rideId}`,
      );
      const data = await response.json();
      return reply.status(response.status).send(data);
    },
  );

  // ── GET /rides/:rideId/stream (SSE proxy) ────────────────────────────────
  app.get<{ Params: { rideId: string } }>(
    "/rides/:rideId/stream",
    async (req, reply) => {
      const { rideId } = req.params;
      const notifUrl = `${env.NOTIFICATION_SERVICE_URL}/rides/${rideId}/stream`;

      // Proxy SSE from notification-service
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "*",
      });

      const proxyReq = http.get(notifUrl, (proxyRes) => {
        proxyRes.on("data", (chunk: Buffer) => {
          reply.raw.write(chunk);
        });
        proxyRes.on("end", () => {
          reply.raw.end();
        });
      });

      proxyReq.on("error", (err) => {
        log.error(`SSE proxy error for ride ${rideId}:`, err);
        reply.raw.write(
          `event: error\ndata: {"error":"notification-service unavailable"}\n\n`,
        );
        reply.raw.end();
      });

      req.raw.on("close", () => {
        proxyReq.destroy();
      });

      await reply.hijack();
    },
  );

  // ── GET /health ──────────────────────────────────────────────────────────
  app.get("/health", async () => ({ status: "ok", service: "api-gateway" }));

  // ── GET /debug/broker (dev-only) ───────────────────────────────────────
  if (env.DEBUG_ROUTES) {
    app.get("/debug/broker", async (req, reply) => {
      // Optional token check
      if (env.DEBUG_TOKEN) {
        const token = req.headers["x-debug-token"];
        if (token !== env.DEBUG_TOKEN) {
          return reply.status(403).send({ error: "Forbidden" });
        }
      }

      try {
        const mgmtUrl = new URL(env.RABBITMQ_MANAGEMENT_URL);
        const authHeader = mgmtUrl.username
          ? "Basic " + Buffer.from(`${mgmtUrl.username}:${mgmtUrl.password}`).toString("base64")
          : "";
        const baseUrl = `${mgmtUrl.protocol}//${mgmtUrl.host}`;
        const res = await fetch(`${baseUrl}/api/queues/%2F`, {
          headers: authHeader ? { Authorization: authHeader } : {},
        });
        if (!res.ok) {
          return reply.status(502).send({
            error: "RabbitMQ Management API error",
            status: res.status,
          });
        }
        const allQueues = (await res.json()) as Array<Record<string, unknown>>;

        // Filter to uber-related queues
        const RELEVANT = ["ride.", "location.", "matching.", "notification."];
        const queues = allQueues
          .filter((q) => {
            const name = q.name as string;
            return RELEVANT.some((r) => name.includes(r)) || name.includes(".q");
          })
          .map((q) => ({
            name: q.name,
            messages_ready: q.messages_ready ?? 0,
            messages_unacked: q.messages_unacknowledged ?? 0,
            consumers: q.consumers ?? 0,
            publish_rate: (q.message_stats as Record<string, unknown>)?.publish_details
              ? ((q.message_stats as Record<string, unknown>).publish_details as Record<string, unknown>)?.rate ?? 0
              : 0,
            deliver_rate: (q.message_stats as Record<string, unknown>)?.deliver_get_details
              ? ((q.message_stats as Record<string, unknown>).deliver_get_details as Record<string, unknown>)?.rate ?? 0
              : 0,
          }));

        return { queues, fetched_at: new Date().toISOString() };
      } catch (err) {
        log.error("Debug broker error:", err);
        return reply.status(500).send({
          error: "Failed to fetch broker stats",
          message: (err as Error).message,
        });
      }
    });
    log.info("Debug routes enabled: GET /debug/broker");
  }

  await app.listen({ port: env.GATEWAY_PORT, host: "0.0.0.0" });
  log.info(`API Gateway listening on port ${env.GATEWAY_PORT}`);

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
