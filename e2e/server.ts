import { loadTestEnvironment } from "./environment";

const databaseUrl = loadTestEnvironment();
const storageOrigin = "https://avatar-storage.example.test";
// The application imports dotenv/config. Point it away from the developer's .env.
delete process.env.DOTENV_CONFIG_OVERRIDE;
delete process.env.DOTENV_KEY;
delete process.env.DOTENV_CONFIG_DOTENV_KEY;
Object.assign(process.env, {
  DATABASE_URL: databaseUrl,
  E2E_DATABASE_URL: databaseUrl,
  DOTENV_CONFIG_PATH: ".env.test",
  NODE_ENV: "test",
  SESSION_SECRET: "notedeck-e2e-only-session-secret-0123456789",
  APP_URL: "http://127.0.0.1:4173",
  SUPABASE_URL: storageOrigin,
  SUPABASE_SERVICE_ROLE_KEY: "e2e-local-only",
  GEMINI_API_KEY: "", GOOGLE_OAUTH_CLIENT_ID: "", GOOGLE_OAUTH_CLIENT_SECRET: "",
  YOUTUBE_API_KEY: "", BOOTSTRAP_ADMIN_EMAIL: "",
});

// Exercise real upload, validation, DB persistence and download routes. Only the
// external Supabase object store is replaced, so no cloud account can be touched.
const objects = new Map<string, ArrayBuffer>();
globalThis.fetch = async (input, init) => {
  const request = new Request(input, init);
  const url = new URL(request.url);
  if (url.origin !== storageOrigin) throw new Error("External fetch is disabled in E2E tests.");
  const name = url.pathname.split("/").at(-1)!;
  if (request.method === "POST") {
    objects.set(name, await request.arrayBuffer());
    return new Response(null, { status: 200 });
  }
  if (request.method === "GET") {
    const contents = objects.get(name);
    return contents ? new Response(contents) : new Response(null, { status: 404 });
  }
  if (request.method === "DELETE") {
    const { prefixes } = await request.json() as { prefixes: string[] };
    for (const prefix of prefixes) objects.delete(prefix);
    return new Response(null, { status: 200 });
  }
  return new Response(null, { status: 405 });
};

const { resetDatabase } = await import("./seed");
const { initializeStorage } = await import("../server/store");
const { createApiApp } = await import("../server");
const { createServer } = await import("vite");
if (process.env.DATABASE_URL !== databaseUrl || loadTestEnvironment() !== databaseUrl) {
  throw new Error("The E2E database configuration changed during startup.");
}
await resetDatabase(true);
await initializeStorage();
const app = createApiApp();
const vite = await createServer({ envDir: false, server: { middlewareMode: true }, appType: "spa" });
app.use(vite.middlewares);
app.listen(4173, "127.0.0.1", () => console.log("NoteDeck E2E server ready."));
