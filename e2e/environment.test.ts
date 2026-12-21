import assert from "node:assert/strict";
import { test } from "node:test";
import { testDatabaseUrl } from "./environment";

test("accepts only a local dedicated E2E database", () => {
  assert.equal(testDatabaseUrl("postgres://postgres:password@127.0.0.1:5432/notedeck_e2e"),
    "postgres://postgres:password@127.0.0.1:5432/notedeck_e2e");
  for (const value of [undefined, "", "postgres://localhost/postgres", "postgres://localhost/notedeck_prod",
    "postgres://db.example.supabase.co/notedeck_e2e", "postgres://prod.example.com/notedeck_e2e",
    "postgres://localhost/notedeck_e2e?host=prod.example.com", "postgres://localhost:5432/notedeck_e2e#prod",
    "https://localhost/notedeck_e2e"]) {
    assert.throws(() => testDatabaseUrl(value), /E2E_DATABASE_URL must point to/);
  }
});
