import {
  createLogger,
  createBroker,
  getRedis,
  closeRedis,
  env,
  RoutingKeys,
  RideRequestedSchema,
} from "@mini-uber/shared";

const log = createLogger("matching-service");

const REDIS_GEO_KEY = "drivers:geo";
const REDIS_STATUS_KEY = "drivers:status";
const SEARCH_RADII_KM = [2, 5, 10];
const LOCK_TTL_MS = 30_000;
const MOCK_ETA_SECONDS = 240;

async function main() {
  const redis = await getRedis();
  const broker = await createBroker();

  await broker.subscribe(
    "matching.q",
    [RoutingKeys.RIDE_REQUESTED],
    async (_routingKey, payload) => {
      const parsed = RideRequestedSchema.safeParse(payload);
      if (!parsed.success) {
        log.warn("Invalid ride.requested payload:", parsed.error.flatten());
        return;
      }

      const { rideId, pickup } = parsed.data;
      log.info(`Matching ride ${rideId} at (${pickup.lat}, ${pickup.lng})`);

      let assigned = false;

      for (const radiusKm of SEARCH_RADII_KM) {
        if (assigned) break;

        // GEOSEARCH drivers:geo FROMLONLAT <lng> <lat> BYRADIUS <km> km COUNT 20 ASC
        const candidates = await redis.geoSearch(
          REDIS_GEO_KEY,
          { longitude: pickup.lng, latitude: pickup.lat },
          { radius: radiusKm, unit: "km" },
          { COUNT: 20, SORT: "ASC" },
        );

        log.info(`  radius=${radiusKm}km -> ${candidates.length} candidates`);

        for (const driverId of candidates) {
          if (assigned) break;

          // Check driver status
          const status = await redis.hGet(REDIS_STATUS_KEY, driverId);
          if (status !== "online") {
            log.info(`  skip ${driverId} (status=${status})`);
            continue;
          }

          // Try lock: SET lock:driver:<driverId> <rideId> NX PX 30000
          const lockKey = `lock:driver:${driverId}`;
          const locked = await redis.set(lockKey, rideId, { NX: true, PX: LOCK_TTL_MS });

          if (!locked) {
            log.info(`  skip ${driverId} (lock failed)`);
            continue;
          }

          // Mark driver as busy
          await redis.hSet(REDIS_STATUS_KEY, driverId, "busy");

          // Publish ride.assigned
          await broker.publish(RoutingKeys.RIDE_ASSIGNED, {
            rideId,
            driverId,
            etaSeconds: MOCK_ETA_SECONDS,
          });

          // Persist assignment in ride-service
          try {
            await fetch(`${env.RIDE_SERVICE_URL}/rides/${rideId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "ASSIGNED", driverId }),
            });
          } catch (err) {
            log.warn(`Failed to update ride-service for ${rideId}:`, err);
          }

          log.info(`  ✓ Assigned ride ${rideId} -> driver ${driverId}`);
          assigned = true;
        }
      }

      if (!assigned) {
        await broker.publish(RoutingKeys.RIDE_FAILED, {
          rideId,
          reason: "NO_DRIVERS_AVAILABLE",
        });

        try {
          await fetch(`${env.RIDE_SERVICE_URL}/rides/${rideId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ status: "FAILED" }),
          });
        } catch (err) {
          log.warn(`Failed to update ride-service for ${rideId}:`, err);
        }

        log.info(`  ✗ No drivers for ride ${rideId}`);
      }
    },
  );

  log.info("Matching service started – consuming ride.requested");

  const shutdown = async () => {
    await broker.close();
    await closeRedis();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  log.error("Fatal:", err);
  process.exit(1);
});
