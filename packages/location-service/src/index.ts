import {
  createLogger,
  createBroker,
  getRedis,
  closeRedis,
  RoutingKeys,
  DriverLocationUpdatedSchema,
  DriverStatusChangedSchema,
} from "@mini-uber/shared";

const log = createLogger("location-service");

const REDIS_GEO_KEY = "drivers:geo";
const REDIS_STATUS_KEY = "drivers:status";

async function main() {
  const redis = await getRedis();
  const broker = await createBroker();

  await broker.subscribe(
    "location.q",
    [RoutingKeys.DRIVER_LOCATION_UPDATED, RoutingKeys.DRIVER_STATUS_CHANGED],
    async (routingKey, payload) => {
      if (routingKey === RoutingKeys.DRIVER_LOCATION_UPDATED) {
        const parsed = DriverLocationUpdatedSchema.safeParse(payload);
        if (!parsed.success) {
          log.warn("Invalid driver.location.updated payload:", parsed.error.flatten());
          return;
        }
        const { driverId, lat, lng } = parsed.data;

        // GEOADD drivers:geo <lng> <lat> <driverId>
        await redis.geoAdd(REDIS_GEO_KEY, {
          member: driverId,
          longitude: lng,
          latitude: lat,
        });
        log.info(`GEOADD ${driverId} -> (${lat}, ${lng})`);
      }

      if (routingKey === RoutingKeys.DRIVER_STATUS_CHANGED) {
        const parsed = DriverStatusChangedSchema.safeParse(payload);
        if (!parsed.success) {
          log.warn("Invalid driver.status.changed payload:", parsed.error.flatten());
          return;
        }
        const { driverId, status } = parsed.data;

        // HSET drivers:status <driverId> <status>
        await redis.hSet(REDIS_STATUS_KEY, driverId, status);
        log.info(`HSET status ${driverId} -> ${status}`);
      }
    },
  );

  log.info("Location service started – consuming driver events");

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
