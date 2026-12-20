import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { defaultAccountSettings, settingsProfileUpdateSchema } from "../src/lib/schemas";
import { studyGenerationInstruction } from "./ai";

test("AI generation keeps source grounding with the requested language and difficulty", () => {
  const source = studyGenerationInstruction({ generationLanguage: "source", generationDifficulty: "medium" });
  assert.match(source, /Use the source language/);
  assert.match(source, /comprehension and simple comparisons/);
  const filipino = studyGenerationInstruction({ generationLanguage: "fil", generationDifficulty: "hard" });
  assert.match(filipino, /Write the flashcards in Filipino/);
  assert.match(filipino, /application, comparison and inference grounded in the source/);
  assert.match(filipino, /Use ONLY facts present in the provided source material/);
});

test("Settings names preserve punctuation after normalization", () => {
  assert.deepEqual(settingsProfileUpdateSchema.parse({ name: "  John\t Mar\u200B Z. O'Neil-Aledon\u0000 " }),
    { name: "John Mar Z. O'Neil-Aledon" });
  assert.equal(settingsProfileUpdateSchema.safeParse({ name: "\u200B." }).success, false);
  assert.equal(settingsProfileUpdateSchema.safeParse({ name: "A".repeat(61) }).success, false);
});

test("Settings routes protect profile updates, exports and permanent deletion", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "notedeck-settings-test-"));
  const cwd = process.cwd();
  t.mock.method(console, "info", () => {});
  const previousSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = "test-fixture-notedeck-settings-session-secret";
  t.after(async () => {
    if (previousSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = previousSecret;
    await rm(directory, { recursive: true, force: true });
  });
  process.chdir(directory);
  const { readDb, writeDb } = await import("./store").finally(() => process.chdir(cwd));
  const { createApiApp } = await import("../server");
  const server = createApiApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const password = "local-test-fixture-password";

  function request(path: string, cookie = "", method = "GET", body?: unknown, requestOrigin = origin) {
    return fetch(origin + "/api" + path, {
      method,
      headers: { Cookie: cookie, Origin: requestOrigin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function signup(name: string) {
    const email = `${name}@example.test`;
    const response = await request("/auth/signup", "", "POST", { name, email, password, acceptTerms: true });
    assert.equal(response.status, 201);
    const { user } = await response.json();
    const cookie = response.headers.getSetCookie()[0].split(";")[0];
    return { id: user.id as string, email, cookie };
  }
  const owner = await signup("owner");
  const other = await signup("other");
  const settingsDefaults = defaultAccountSettings;

  await t.test("profile photos validate bytes, persist the URL, and restrict image access", async (t) => {
    const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;
    process.env.SUPABASE_URL = "https://storage.example.test";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture-key";
    t.after(() => {
      if (SUPABASE_URL === undefined) delete process.env.SUPABASE_URL; else process.env.SUPABASE_URL = SUPABASE_URL;
      if (SUPABASE_SERVICE_ROLE_KEY === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = SUPABASE_SERVICE_ROLE_KEY;
    });
    const files = new Map<string, Uint8Array>();
    const fetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith(origin)) return fetch(input, init);
      assert(url.startsWith("https://storage.example.test/storage/v1/object/"));
      const name = url.split("/").at(-1)!;
      if (init?.method === "POST") { files.set(name, init.body as Uint8Array); return Response.json({}); }
      if (init?.method === "DELETE") {
        for (const prefix of JSON.parse(String(init.body)).prefixes) files.delete(prefix);
        return Response.json([]);
      }
      const bytes = files.get(name);
      return bytes ? new Response(new Uint8Array(bytes)) : new Response(null, { status: 404 });
    });
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j2EYAAAAASUVORK5CYII=", "base64");
    function upload(bytes: Uint8Array, cookie = owner.cookie) {
      const body = new FormData();
      body.append("photo", new Blob([new Uint8Array(bytes)], { type: "image/png" }), "photo.png");
      return fetch(origin + "/api/profile/avatar", { method: "POST", headers: { Cookie: cookie, Origin: origin }, body });
    }
    assert.equal((await upload(png, "")).status, 401);
    assert.equal((await upload(Buffer.from("<svg></svg>"))).status, 400);
    assert.equal((await upload(Buffer.alloc(5 * 1024 * 1024 + 1))).status, 413);
    const first = await upload(png);
    assert.equal(first.status, 200);
    const url = (await first.json()).user.avatarUrl as string;
    assert.match(url, /^\/api\/profile\/avatar\//);
    assert.match((await readDb()).users.find(user => user.id === owner.id)?.avatarUrl ?? "", /^https:\/\/storage\.example\.test\/storage\/v1\/object\/authenticated\//);
    assert.equal((await (await request("/auth/me", owner.cookie)).json()).user.avatarUrl, url);
    assert.equal((await fetch(origin + url)).status, 401);
    assert.equal((await fetch(origin + url, { headers: { Cookie: other.cookie } })).status, 404);
    const groupDb = await readDb();
    groupDb.studyGroups = [{ id: "avatar-test-group", name: "Avatar test", ownerId: owner.id,
      memberIds: [owner.id, other.id], inviteCode: "ABCDEF1234567890", createdAt: new Date().toISOString() }];
    await writeDb(groupDb);
    const shared = await fetch(origin + url, { headers: { Cookie: other.cookie } });
    assert.equal(shared.status, 200);
    const groupDetail = await (await request("/study-groups/avatar-test-group", other.cookie)).json();
    assert.equal(groupDetail.group.members.find((member: { id: string }) => member.id === owner.id).avatarUrl, url);
    const cleanDb = await readDb();
    cleanDb.studyGroups = [];
    await writeDb(cleanDb);
    const image = await fetch(origin + url, { headers: { Cookie: owner.cookie } });
    assert.equal(image.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    const second = await upload(png);
    assert.equal(second.status, 200);
    const secondUrl = (await second.json()).user.avatarUrl;
    assert.notEqual(secondUrl, url);
    assert.equal(files.size, 1);
    assert.equal((await request("/profile/avatar", owner.cookie, "DELETE")).status, 200);
    assert.equal(files.size, 0);
    assert.equal((await (await request("/auth/me", owner.cookie)).json()).user.avatarUrl, undefined);
  });

  await t.test("generation rejects unknown language and difficulty before creating a job", async () => {
    for (const query of ["generationLanguage=unknown", "generationDifficulty=extreme", "generationDifficulty=easy&generationDifficulty=hard"]) {
      const response = await request(`/generate?${query}`, owner.cookie, "POST", { text: "Sufficient test notes for a generation request." });
      assert.equal(response.status, 400);
      assert.match((await response.json()).error, /output language and generation difficulty/);
    }
    assert.equal((await readDb()).generationJobs.length, 0);
  });

  await t.test("generation accepts an account beyond the old daily cap and reports a provider 429", async (t) => {
    const db = await readDb();
    const now = new Date().toISOString();
    for (let i = 0; i < 5; i++) {
      db.generationJobs.push({ id: `earlier-job-${i}`, userId: owner.id, sourceKind: "text", status: "done",
        previewResult: null, stepMessage: "", resultSetId: null, resultGuideId: null, error: null, createdAt: now, updatedAt: now });
    }
    await writeDb(db);
    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "fixture-gemini-key";
    t.after(() => {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousKey;
    });
    const fetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
      String(input).startsWith(origin) ? fetch(input, init) : Response.json({
        error: { status: "RESOURCE_EXHAUSTED", code: 429, message: "Provider quota exhausted" },
      }, { status: 429 }));
    const me = await (await request("/auth/me", owner.cookie)).json();
    assert.equal(me.generationsUsedToday, undefined);
    assert.equal(me.dailyGenerationLimit, undefined);
    const response = await request("/generate", owner.cookie, "POST", { text: "A primary key uniquely identifies a row in a table." });
    assert.equal(response.status, 202);
    const { jobId } = await response.json();
    for (let i = 0; i < 50; i++) {
      const { job } = await (await request(`/generate/${jobId}`, owner.cookie)).json();
      if (job.status === "failed") {
        assert.match(job.error, /try again in a moment/i);
        return;
      }
      await delay(20);
    }
    assert.fail("The mocked generation did not finish.");
  });

  await t.test("an old generation preview cannot save placeholder cards", async () => {
    const db = await readDb();
    const job = db.generationJobs.find(job => job.id === "earlier-job-0")!;
    const study_guide = { summary: "Database notes.", key_concepts: [{ heading: "Keys", bullets: ["Keys identify rows."] }], important_terms: ["Primary key"] };
    job.previewResult = { title: "Database", study_guide,
      cards: [{ term: "Primary key", definition: "Named in the source without an explanation." }] };
    await writeDb(db);
    const payload = { title: job.previewResult.title, study_guide };
    const rejected = await request(`/generate/${job.id}/save`, owner.cookie, "POST", payload);
    assert.equal(rejected.status, 400);
    assert.match((await rejected.json()).error, /meaningful definition/);
    assert.equal((await readDb()).cards.length, 0);
    const corrected = await request(`/generate/${job.id}/save`, owner.cookie, "POST", {
      ...payload, cards: [{ term: "Primary key", definition: "Uniquely identifies a row in a table." }],
    });
    assert.equal(corrected.status, 201);
    const { setId } = await corrected.json();
    assert.equal((await readDb()).cards.find(card => card.setId === setId)?.definition, "Uniquely identifies a row in a table.");
    assert.equal((await readDb()).generationJobs.find(entry => entry.id === job.id)?.previewResult, null);
    assert.equal((await request(`/sets/${setId}`, owner.cookie, "DELETE")).status, 200);
  });

  await t.test("video recommendations are private to their set, cached and removed with it", async t => {
    const previous = process.env.YOUTUBE_API_KEY;
    process.env.YOUTUBE_API_KEY = "fixture-youtube-key";
    t.after(() => { if (previous === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = previous; });
    const realFetch = globalThis.fetch;
    let searches = 0;
    t.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      if (String(input).startsWith(origin)) return realFetch(input, init);
      if (String(input).includes("/youtube/v3/search")) {
        searches++;
        return Response.json({ items: [{ id: { videoId: "video-id-1x" } }] });
      }
      return Response.json({ items: [{ id: "video-id-1x", snippet: { title: "Database lesson", channelTitle: "Example", liveBroadcastContent: "none" },
        status: { privacyStatus: "public", embeddable: true, madeForKids: false }, contentDetails: { duration: "PT5M" } }] });
    });
    const created = await request("/sets", owner.cookie, "POST", { title: "Database", cards: [{ term: "Key", definition: "Identifies a row." }] });
    assert.equal(created.status, 201);
    const { set } = await created.json();
    const endpoint = `/sets/${set.id}/videos`;
    assert.equal((await request(endpoint, other.cookie)).status, 404);
    assert.equal((await request(endpoint, other.cookie, "POST", { query: "Database keys" })).status, 404);
    const first = await request(endpoint, owner.cookie, "POST", { query: "Database keys" });
    assert.equal(first.status, 200);
    assert.equal((await first.json()).result.videos[0].id, "video-id-1x");
    assert.equal((await request(endpoint, owner.cookie, "POST", { query: "Database keys" })).status, 200);
    assert.equal(searches, 1);
    assert.equal((await request(endpoint, owner.cookie)).status, 200);
    assert.equal((await request(endpoint, owner.cookie, "DELETE")).status, 200);
    assert.equal((await (await request(endpoint, owner.cookie)).json()).result, null);
    assert.equal((await request(`/sets/${set.id}`, owner.cookie, "DELETE")).status, 200);
  });

  await t.test("settings work for existing accounts and reject unauthorized or invalid updates", async () => {
    const before = await readDb();
    assert.equal(before.users.find((user) => user.id === owner.id)?.settings, undefined);
    const defaults = await request("/settings", owner.cookie);
    assert.equal(defaults.status, 200);
    assert.match(defaults.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual((await defaults.json()).settings, settingsDefaults);
    assert.equal((await request("/settings")).status, 401);
    assert.equal((await request("/settings", "", "PATCH", { theme: "light" })).status, 401);
    const crossOrigin = await request("/settings", owner.cookie, "PATCH", { theme: "light" }, "https://example.test");
    assert.equal(crossOrigin.status, 403);
    assert.equal((await crossOrigin.json()).error.code, "forbidden");

    for (const invalid of [{}, { theme: "solar" }, { reduceMotion: "yes" }, { textSize: "tiny" },
      { userId: other.id, theme: "light" }, { dailyStudyGoal: 4 }, { dailyStudyGoal: 201 }, { flashcardFirstSide: "back" },
      { quizQuestionCount: 0 }, { quizTimer: "yes" }, { generationLanguage: "unknown" }, { generationDifficulty: "extreme" }]) {
      const response = await request("/settings", owner.cookie, "PATCH", invalid);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, "invalid_request");
    }
    assert.deepEqual((await (await request("/settings", owner.cookie)).json()).settings, settingsDefaults);
  });

  await t.test("separate settings changes merge, persist and stay scoped to the current user", async () => {
    const updates = await Promise.all([
      request("/settings", owner.cookie, "PATCH", { theme: "system", dailyStudyGoal: 45, quizTimer: true, generationLanguage: "fil" }),
      request("/settings", owner.cookie, "PATCH", { textSize: "large", reduceMotion: true }),
    ]);
    assert.deepEqual(updates.map(({ status }) => status), [200, 200]);
    const after = { theme: "system", textSize: "large", reduceMotion: true, dailyStudyGoal: 45, quizTimer: true, generationLanguage: "fil" };
    assert.deepEqual((await (await request("/settings", owner.cookie)).json()).settings, { ...settingsDefaults, ...after });
    assert.deepEqual((await (await request("/settings", other.cookie)).json()).settings, settingsDefaults);
    const db = await readDb();
    assert.deepEqual(db.users.find((user) => user.id === owner.id)?.settings, after);
  });

  await t.test("profile validation and CSRF failures share the Settings error shape", async () => {
    const invalid = await request("/profile", owner.cookie, "PATCH", { name: " A " });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, "invalid_request");
    const crossOrigin = await request("/profile", owner.cookie, "PATCH", { name: "Cross Origin" }, "https://example.test");
    assert.equal(crossOrigin.status, 403);
    assert.equal((await crossOrigin.json()).error.code, "forbidden");
    const valid = await request("/profile", owner.cookie, "PATCH", { name: "  John  Mar Z. O'Neil " });
    assert.equal(valid.status, 200);
    assert.equal((await valid.json()).user.name, "John Mar Z. O'Neil");
  });

  await t.test("a large export stays scoped and contains no credentials", async () => {
    const db = await readDb();
    db.users.find((user) => user.id === owner.id)!.googleSubject = "private-google-fixture";
    const createdAt = new Date().toISOString();
    db.studySets.push({ id: "owner-set", userId: owner.id, folderId: null, title: "Test set", sourceType: "manual", createdAt, updatedAt: createdAt },
      { id: "other-set", userId: other.id, folderId: null, title: "Other private set", sourceType: "manual", createdAt, updatedAt: createdAt });
    for (let i = 0; i < 5000; i++) {
      db.cards.push({ id: `owner-card-${i}`, setId: "owner-set", term: `Term ${i}`, definition: "D".repeat(400),
        position: i, isStarred: false, masteryStatus: "new" });
    }
    db.folders = [{ id: "owner-folder", userId: owner.id, name: "Owned Folder" }];
    db.studyGuides.push({ id: "owner-guide", userId: owner.id, setId: "owner-set", title: "Owned Guide",
      content: { summary: "Test summary", key_concepts: [{ heading: "Concept", bullets: ["Bullet"] }], important_terms: [] },
      createdAt, updatedAt: createdAt });
    db.generationJobs.push({ id: "owner-job", userId: owner.id, status: "failed", stepMessage: "Test fixture",
      sourceKind: "text", previewResult: null, resultSetId: "owner-set", resultGuideId: "owner-guide",
      error: "Test fixture", createdAt, updatedAt: createdAt });
    db.quizAttempts.push({ id: "owner-quiz", userId: owner.id, setId: "owner-set", attemptType: "practice_test",
      score: 2, total: 2, createdAt });
    (db.matchRounds ??= []).push({ id: "owner-match", userId: owner.id, setId: "owner-set", cardCount: 2,
      startedAt: createdAt, status: "started", tiles: [] });
    (db.pointTransactions ??= []).push({ id: "owner-purchase", userId: owner.id, sourceId: "fixture-item",
      kind: "purchase", itemName: "Fixture cosmetic", amount: 5, createdAt });
    db.studyGroups = [
      { id: "owner-group", name: "Owner's Group", ownerId: owner.id, memberIds: [owner.id, other.id], inviteCode: "owner-code", createdAt },
      { id: "other-group", name: "Other's Group", ownerId: other.id, memberIds: [other.id, owner.id], inviteCode: "other-code", createdAt },
    ];
    await writeDb(db);

    const exported = await request("/account/export", owner.cookie);
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get("content-disposition") ?? "", /^attachment; filename="notedeck-data-/);
    assert.match(exported.headers.get("cache-control") ?? "", /no-store/);
    assert.equal(exported.headers.get("x-content-type-options"), "nosniff");
    const raw = await exported.text();
    assert(!raw.includes("Other private set"));
    assert(!/passwordHash|googleSubject|private-google-fixture|inviteCode/.test(raw));
    const data = JSON.parse(raw);
    assert.deepEqual(data.settings, { ...settingsDefaults, theme: "system", textSize: "large", reduceMotion: true,
      dailyStudyGoal: 45, quizTimer: true, generationLanguage: "fil" });
    assert.equal(data.cards.length, 5000);
    assert.equal(data.studySets.length, 1);
  });

  await t.test("password proof is rate limited and bound to the session", async () => {
    const noProof = await request("/account/confirmation?confirmGoogle=ready&passwordGoogle=ready", owner.cookie);
    assert.deepEqual(await noProof.json(), { deleteMs: 0, passwordSetupMs: 0 });
    for (let i = 0; i < 5; i++) {
      const failure = await request("/account/delete-confirmation", other.cookie, "POST", { password: "incorrect" });
      assert.equal(failure.status, 403);
    }
    const limited = await request("/account/delete-confirmation", other.cookie, "POST", { password });
    assert.equal(limited.status, 429);
    assert(Number(limited.headers.get("retry-after")) > 0);
    assert.equal((await limited.json()).error.code, "rate_limited");
  });

  await t.test("delete requires matching email and proof, preserves the last administrator, and safely rejects replay", async () => {
    const confirm = await request("/account/delete-confirmation", owner.cookie, "POST", { password });
    assert.equal(confirm.status, 200);
    const proof = confirm.headers.getSetCookie()[0];
    assert.match(proof, /HttpOnly/i);
    assert.match(proof, /SameSite=Lax/i);
    const confirmed = `${owner.cookie}; ${proof.split(";")[0]}`;
    const transplant = await request("/account/confirmation", `${other.cookie}; ${proof.split(";")[0]}`);
    assert.equal((await transplant.json()).deleteMs, 0);
    const status = await request("/account/confirmation", confirmed);
    assert((await status.json()).deleteMs > 0);

    assert.equal((await request("/account", confirmed, "DELETE", { email: other.email })).status, 400);
    assert.equal((await request("/account", owner.cookie, "DELETE", { email: owner.email })).status, 403);

    let db = await readDb();
    db.users.find((user) => user.id === owner.id)!.role = "admin";
    await writeDb(db);
    const lastAdmin = await request("/account", confirmed, "DELETE", { email: owner.email });
    assert.equal(lastAdmin.status, 400);
    assert.match((await lastAdmin.json()).error.message, /last active administrator/);

    db = await readDb();
    db.users.find((user) => user.id === other.id)!.role = "admin";
    await writeDb(db);
    const deleted = await request("/account", confirmed, "DELETE", { email: owner.email.toUpperCase() });
    assert.equal(deleted.status, 200);
    assert.equal((await request("/account", confirmed, "DELETE", { email: owner.email })).status, 401);
    db = await readDb();
    assert.deepEqual(db.users.map((user) => user.id), [other.id]);
    assert.deepEqual(db.studySets.map((set) => set.id), ["other-set"]);
    assert.deepEqual(db.cards, []);
    assert.deepEqual(db.folders, []);
    assert.deepEqual(db.studyGuides, []);
    assert.deepEqual(db.generationJobs, []);
    assert.deepEqual(db.quizAttempts, []);
    assert.deepEqual(db.matchRounds, []);
    assert.deepEqual(db.pointTransactions, []);
    assert.deepEqual(db.studyGroups?.map(({ id, memberIds }) => ({ id, memberIds })), [{ id: "other-group", memberIds: [other.id] }]);
  });
});
