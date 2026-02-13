import Database from "better-sqlite3";
import path from "path";
import fs from "fs";
import { env } from "./config";
import { createLogger } from "./logger";

const log = createLogger("db");

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (db) return db;

  const dbPath = path.resolve(env.DB_PATH);
  const dir = path.dirname(dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    log.info(`Created data directory: ${dir}`);
  }

  db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  log.info(`SQLite connected at ${dbPath}`);
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

export function runMigrations(): void {
  const database = getDb();
  database.exec(`
    CREATE TABLE IF NOT EXISTS rides (
      id          TEXT PRIMARY KEY,
      rider_id    TEXT NOT NULL,
      pickup_lat  REAL NOT NULL,
      pickup_lng  REAL NOT NULL,
      status      TEXT NOT NULL DEFAULT 'MATCHING',
      driver_id   TEXT,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
  `);
  log.info("Migrations applied");
}
