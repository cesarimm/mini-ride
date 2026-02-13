import { createClient, RedisClientType } from "redis";
import { env } from "./config";
import { createLogger } from "./logger";

const log = createLogger("redis");

let client: RedisClientType | null = null;

export async function getRedis(): Promise<RedisClientType> {
  if (client && client.isOpen) return client;

  client = createClient({ url: env.REDIS_URL }) as RedisClientType;

  client.on("error", (err) => log.error("Redis error:", err));

  try {
    await client.connect();
    log.info("Connected to Redis");
  } catch (err) {
    log.error(
      "Failed to connect to Redis. Install it:\n" +
        "  brew install redis && brew services start redis\n" +
        "  Verify: redis-cli ping\n",
    );
    throw err;
  }
  return client;
}

export async function closeRedis(): Promise<void> {
  if (client && client.isOpen) {
    await client.quit();
    client = null;
  }
}
