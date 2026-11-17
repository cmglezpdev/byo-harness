import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import * as schema from "./schema.ts";

const MIGRATIONS_FOLDER = resolve(import.meta.dirname, "../../../drizzle");

/**
 * Opens the SQLite file (":memory:" for tests) and applies pending migrations.
 * better-sqlite3 is synchronous, so this is too.
 */
export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });

  const sqlite = new Database(path);
  sqlite.pragma("journal_mode = WAL");
  // SQLite ignores foreign keys (and ON DELETE CASCADE) unless each connection turns them on.
  sqlite.pragma("foreign_keys = ON");

  const db = drizzle({ client: sqlite, schema });
  migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db;
}

export type Db = ReturnType<typeof openDatabase>;
