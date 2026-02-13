import Fastify, { FastifyReply, FastifyRequest } from "fastify";
import {
  env,
  createLogger,
  createBroker,
  RoutingKeys,
} from "@mini-uber/shared";

const log = createLogger("notification-service");
const app = Fastify({ logger: false });

// In-memory map: rideId -> Set of SSE reply objects
const sseClients = new Map<string, Set<FastifyReply>>();

function sendSSE(rideId: string, event: string, data: unknown) {
  const clients = sseClients.get(rideId);
  if (!clients || clients.size === 0) {
    log.info(`No SSE clients for ride ${rideId}`);
    return;
  }
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const reply of clients) {
    reply.raw.write(payload);
  }
  log.info(`SSE sent to ${clients.size} client(s) for ride ${rideId}: ${event}`);
}

async function main() {
  const broker = await createBroker();

  // Subscribe to ride.* events
  await broker.subscribe(
    "notification.q",
    ["ride.*"],
    async (routingKey, payload) => {
      const data = payload as Record<string, unknown>;
      const rideId = data.rideId as string | undefined;
      if (!rideId) {
        log.warn(`Received ${routingKey} without rideId`);
        return;
      }

      log.info(`Event ${routingKey} for ride ${rideId}`);
      sendSSE(rideId, routingKey, data);
    },
  );

  // ── GET /rides/:rideId/stream (SSE) ─────────────────────────────────────
  app.get<{ Params: { rideId: string } }>(
    "/rides/:rideId/stream",
    async (req: FastifyRequest<{ Params: { rideId: string } }>, reply: FastifyReply) => {
      const { rideId } = req.params;

      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "*",
      });

      // Send initial connected event
      reply.raw.write(`event: connected\ndata: {"rideId":"${rideId}"}\n\n`);

      // Register client
      if (!sseClients.has(rideId)) {
        sseClients.set(rideId, new Set());
      }
      sseClients.get(rideId)!.add(reply);
      log.info(`SSE client connected for ride ${rideId}`);

      // Keep-alive heartbeat every 15 seconds
      const heartbeat = setInterval(() => {
        reply.raw.write(": heartbeat\n\n");
      }, 15_000);

      // Cleanup on close
      req.raw.on("close", () => {
        clearInterval(heartbeat);
        sseClients.get(rideId)?.delete(reply);
        if (sseClients.get(rideId)?.size === 0) {
          sseClients.delete(rideId);
        }
        log.info(`SSE client disconnected for ride ${rideId}`);
      });

      // Don't end the response – keep it open for SSE
      await reply.hijack();
    },
  );

  // ── GET /health ──────────────────────────────────────────────────────────
  app.get("/health", async () => ({ status: "ok", service: "notification-service" }));

  await app.listen({ port: env.NOTIFICATION_SERVICE_PORT, host: "0.0.0.0" });
  log.info(`Listening on port ${env.NOTIFICATION_SERVICE_PORT}`);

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
