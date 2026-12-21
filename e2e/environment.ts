import { readFileSync, existsSync } from "node:fs";
import { parse } from "dotenv";

export function testDatabaseUrl(value: string | undefined): string {
  const error = new Error("E2E_DATABASE_URL must point to a disposable local PostgreSQL database named notedeck_e2e (no connection options). See .env.test.example.");
  if (!value) throw error;
  let url: URL;
  try { url = new URL(value); } catch { throw error; }
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.pathname !== "/notedeck_e2e" || url.search || url.hash) throw error;
  return url.href;
}

export function loadTestEnvironment() {
  const file = existsSync(".env.test") ? parse(readFileSync(".env.test")) : {};
  return testDatabaseUrl(process.env.E2E_DATABASE_URL ?? file.E2E_DATABASE_URL);
}
