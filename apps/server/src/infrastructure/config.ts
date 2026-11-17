import { resolve } from "node:path";

export interface Config {
  port: number;
  /** SQLite file. Defaults to apps/server/data/byo.sqlite. */
  databasePath: string;
}

export function loadConfig(): Config {
  if (!process.env.AI_GATEWAY_API_KEY) {
    throw new Error("Set AI_GATEWAY_API_KEY in .env at the repo root (see .env.example).");
  }
  return {
    port: Number(process.env.PORT ?? 3001),
    databasePath: process.env.DATABASE_PATH ?? resolve(import.meta.dirname, "../../data/byo.sqlite"),
  };
}
