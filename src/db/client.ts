import Database from "better-sqlite3";
import { drizzle, BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { readFileSync, readdirSync } from "fs";
import { fileURLToPath } from "url";
import { join, dirname } from "path";
import * as schema from "./schema.js";

export type KoboDb = BetterSQLite3Database<typeof schema>;

let _db: KoboDb | null = null;
let _sqlite: Database.Database | null = null;

export function configureDb(databaseUrl: string): KoboDb {
  const filePath = databaseUrl.replace(/^sqlite:\/\//, "");
  _sqlite = new Database(filePath);
  _sqlite.pragma("journal_mode = WAL");
  _sqlite.pragma("foreign_keys = ON");
  _db = drizzle(_sqlite, { schema });
  return _db;
}

export function getDb(): KoboDb {
  if (!_db) throw new Error("kobo-sync DB not configured. Call createKoboRouter() first.");
  return _db;
}

export function runMigrations(): void {
  if (!_sqlite) throw new Error("kobo-sync DB not configured. Call createKoboRouter() first.");

  const migrationsDir = join(
    dirname(fileURLToPath(import.meta.url)),
    "../../migrations",
  );

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), "utf8");
    _sqlite.exec(sql);
  }
}
