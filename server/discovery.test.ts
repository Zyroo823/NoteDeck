import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PRACTICE_QUIZ_VERSION, QUIZ_DIFFICULTY_VERSION } from "./generated-test";
import { MIN_PRACTICE_QUESTIONS, MOCK_QUESTIONS } from "../src/lib/quizFormat";

test("published kinds are independently discoverable, and only owners can change visibility", async t => {
  const directory = await mkdtemp(join(tmpdir(), "notedeck-discovery-test-"));
  const cwd = process.cwd();
  process.chdir(directory);
  const { readDb, writeDb, createSessionToken } = await import("./store").finally(() => process.chdir(cwd));
  const { createApiApp } = await import("../server");
  const db = await readDb();
  db.users.push(
    { id: "owner", name: "Biology Learner", email: "private-owner@example.test", createdAt: "now", equippedCosmetics: { avatar: "jade", frame: "midnight-orbitals" } },
    { id: "viewer", name: "Viewer", email: "private-viewer@example.test", createdAt: "now" },
  );
  const question = (index: number) => ({ prompt: `Question ${index}`, choices: ["B", "C", "D", "A"], correctIndex: 3 });
  db.studySets.push({
    id: "study", title: "Cells", userId: "owner", sourceType: "manual", folderId: null, createdAt: "now", updatedAt: "now",
    studySource: { text: "PRIVATE SOURCE", truncated: false },
    generatedTest: Array.from({ length: MIN_PRACTICE_QUESTIONS }, (_, i) => question(i)),
    practiceQuizVersion: PRACTICE_QUIZ_VERSION,
    mockTest: Array.from({ length: MOCK_QUESTIONS }, (_, i) => ({ ...question(i), explanation: "PRIVATE KEY" })),
    mockQuizVersion: QUIZ_DIFFICULTY_VERSION,
  });
  db.cards.push({ id: "card", setId: "study", term: "Cell", definition: "Unit of life", position: 0, isStarred: true, masteryStatus: "mastered" });
  await writeDb(db);
  const server = createApiApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const token = (id: string) => `notedeck_session=${createSessionToken(db.users.find(user => user.id === id)!)}`;
  const request = (path: string, who = "viewer", body?: unknown) => fetch(origin + "/api" + path, {
    method: body ? "PATCH" : "GET", headers: { Origin: origin, Cookie: who ? token(who) : "", "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const publish = { is_public: true, description: "A set", tags: ["biology"] };
  assert.equal((await request("/discovery/search?q=cells", "")).status, 401);
  assert.equal((await request("/discovery/search?q=cells&limit=100")).status, 400);
  assert.equal((await request("/discovery/materials/flashcards/study")).status, 404);
  assert.equal((await (await request("/discovery/search?q=cells")).json()).total, 0);
  assert.equal((await request("/sets/study/publication/flashcards", "viewer", publish)).status, 404);
  assert.equal((await request("/sets/study/publication/flashcards", "owner", { ...publish, tags: Array(9).fill("tag") })).status, 400);
  assert.equal((await request("/sets/study/publication/flashcards", "owner", publish)).status, 200);
  const detail = await (await request("/discovery/materials/flashcards/study")).json();
  assert.deepEqual(detail.cards, [{ term: "Cell", definition: "Unit of life" }]);
  assert.equal(detail.owner.email, undefined);
  assert.equal(detail.owner.frameId, "midnight-orbitals");
  assert.equal(detail.studySource, undefined);
  assert.equal((await request("/discovery/materials/practice/study")).status, 404);
  assert.equal((await request("/discovery/materials/mock/study")).status, 404);
  assert.equal((await request("/sets/study/publication/practice", "owner", publish)).status, 200);
  assert.equal((await request("/sets/study/publication/mock", "owner", publish)).status, 200);
  const page = await (await request("/discovery/search?q=biology&limit=2")).json();
  assert.equal(page.total, 4);
  assert.deepEqual(page.results.map((result: { kind: string }) => result.kind), ["users", "flashcards"]);
  const next = await (await request("/discovery/search?q=biology&limit=2&offset=2")).json();
  assert.deepEqual(next.results.map((result: { kind: string }) => result.kind), ["practice", "mock"]);
  const mock = await (await request("/discovery/materials/mock/study")).json();
  assert.deepEqual(Object.keys(mock.questions[0]).sort(), ["choices", "prompt"]);
  assert.equal(mock.questions.length, MOCK_QUESTIONS);
  const profile = await (await request("/discovery/users/owner")).json();
  assert.equal(profile.materials.length, 3);
  assert.equal(profile.profile.email, undefined);
  assert.equal((await request("/sets/study")).status, 404);
  assert.equal((await request("/sets/study/publication/flashcards", "owner", { ...publish, is_public: false })).status, 200);
  assert.equal((await request("/discovery/materials/flashcards/study")).status, 404);
  assert.equal((await request("/discovery/materials/practice/study")).status, 200);
  assert.equal((await (await request("/discovery/users/owner")).json()).materials.length, 2);
  assert.equal((await (await request("/discovery/search?q=%25")).json()).total, 0);
});
