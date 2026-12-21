import { defineConfig, devices } from "@playwright/test";
import { loadTestEnvironment } from "./e2e/environment";

const databaseUrl = loadTestEnvironment();

export default defineConfig({
  testDir: "./e2e",
  testMatch: "**/*.spec.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://127.0.0.1:4173",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "tsx e2e/server.ts",
    env: { E2E_DATABASE_URL: databaseUrl },
    url: "http://127.0.0.1:4173/login",
    reuseExistingServer: false,
    timeout: 90_000,
  },
});
