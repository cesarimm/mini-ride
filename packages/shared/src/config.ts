import { config } from "dotenv";
import path from "path";

const ROOT_DIR = path.resolve(__dirname, "../../..");
config({ path: path.join(ROOT_DIR, ".env") });

const rawDbPath = process.env.DB_PATH ?? "./data/uber.sqlite";

export const env = {
  AMQP_URL: process.env.AMQP_URL ?? "amqp://localhost:5672",
  REDIS_URL: process.env.REDIS_URL ?? "redis://localhost:6379",
  DB_PATH: path.isAbsolute(rawDbPath) ? rawDbPath : path.resolve(ROOT_DIR, rawDbPath),
  DEV_INMEMORY_BROKER: process.env.DEV_INMEMORY_BROKER === "true",

  GATEWAY_PORT: parseInt(process.env.GATEWAY_PORT ?? "3000", 10),
  RIDE_SERVICE_PORT: parseInt(process.env.RIDE_SERVICE_PORT ?? "3001", 10),
  LOCATION_SERVICE_PORT: parseInt(process.env.LOCATION_SERVICE_PORT ?? "3002", 10),
  MATCHING_SERVICE_PORT: parseInt(process.env.MATCHING_SERVICE_PORT ?? "3003", 10),
  NOTIFICATION_SERVICE_PORT: parseInt(process.env.NOTIFICATION_SERVICE_PORT ?? "3004", 10),

  RIDE_SERVICE_URL: `http://localhost:${process.env.RIDE_SERVICE_PORT ?? "3001"}`,
  NOTIFICATION_SERVICE_URL: `http://localhost:${process.env.NOTIFICATION_SERVICE_PORT ?? "3004"}`,

  DEBUG_ROUTES: process.env.DEBUG_ROUTES === "true",
  DEBUG_TOKEN: process.env.DEBUG_TOKEN ?? "",
  RABBITMQ_MANAGEMENT_URL: process.env.RABBITMQ_MANAGEMENT_URL ?? "http://guest:guest@localhost:15672",
};
