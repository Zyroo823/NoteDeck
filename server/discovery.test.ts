import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { PRACTICE_QUIZ_VERSION, QUIZ_DIFFICULTY_VERSION } from "./generated-test";
import { MIN_PRACTICE_QUESTIONS, MOCK_QUESTIONS } from "../src/lib/quizFormat";
import { getLeaderboard, leaderboardCutoff } from "./discovery";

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
    { id: "other", name: "Other learner", email: "other@example.test", createdAt: "now" },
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

  await t.test("like toggles are authenticated, unique, idempotent, and independent per kind", async () => {
    const like = (kind: string, liked: boolean, who = "viewer") => request(`/discovery/materials/${kind}/study/like`, who, { liked });
    assert.equal((await like("flashcards", true, "")).status, 401);
    assert.equal((await like("flashcards", true, "owner")).status, 403);
    assert.equal((await like("guides", true)).status, 400);
    assert.equal((await request("/discovery/materials/flashcards/study/like", "viewer", { liked: "yes" })).status, 400);
    const concurrent = await Promise.all([like("flashcards", true), like("flashcards", true)]);
    for (const response of concurrent) {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { liked: true, likeCount: 1, canLike: true });
    }
    assert.equal((await readDb()).setLikes?.length, 1);
    assert.deepEqual(await (await like("practice", true)).json(), { liked: true, likeCount: 1, canLike: true });
    assert.deepEqual(await (await like("flashcards", true, "other")).json(), { liked: true, likeCount: 2, canLike: true });
    const ownerDetail = await (await request("/discovery/materials/flashcards/study", "owner")).json();
    assert.equal(ownerDetail.likeCount, 2);
    assert.equal(ownerDetail.canLike, false);
    const detail = await (await request("/discovery/materials/flashcards/study")).json();
    assert.equal(detail.liked, true);
    const search = await (await request("/discovery/search?q=cells&type=flashcards")).json();
    assert.equal(search.results[0].likeCount, 2);
    assert.equal(search.results[0].liked, true);
    assert.deepEqual(await (await like("practice", false)).json(), { liked: false, likeCount: 0, canLike: true });
    assert.deepEqual(await (await like("practice", false)).json(), { liked: false, likeCount: 0, canLike: true });
    assert.deepEqual(await (await like("mock", true)).json(), { liked: true, likeCount: 1, canLike: true });
  });

  await t.test("leaderboard ranks by active likes, period and type, paginates, and sums creators", async () => {
    const snapshot = await readDb();
    snapshot.setLikes!.find(like => like.userId === "other")!.createdAt = "2000-01-01T00:00:00.000Z";
    await writeDb(snapshot);
    assert.equal((await request("/discovery/leaderboard?limit=100")).status, 400);
    assert.equal((await request("/discovery/leaderboard?period=invalid")).status, 400);
    const first = await (await request("/discovery/leaderboard?limit=1")).json();
    assert.equal(first.total, 2);
    assert.deepEqual(first.results.map((row: { kind: string; rank: number; periodLikes: number }) => [row.kind, row.rank, row.periodLikes]), [["flashcards", 1, 2]]);
    const second = await (await request("/discovery/leaderboard?limit=1&offset=1")).json();
    assert.deepEqual(second.results.map((row: { kind: string; rank: number }) => [row.kind, row.rank]), [["mock", 2]]);
    const week = await (await request("/discovery/leaderboard?type=flashcards&period=week")).json();
    assert.equal(week.results[0].periodLikes, 1);
    assert.equal(week.results[0].likeCount, 2);
    const month = await (await request("/discovery/leaderboard?type=flashcards&period=month")).json();
    assert.equal(month.results[0].periodLikes, 1);
    const creators = await (await request("/discovery/leaderboard?type=creators")).json();
    assert.equal(creators.results[0].owner.id, "owner");
    assert.equal(creators.results[0].owner.frameId, "midnight-orbitals");
    assert.equal(creators.results[0].owner.email, undefined);
    assert.equal(creators.results[0].periodLikes, 3);
    assert.equal(creators.results[0].materialCount, 2);
    const empty = await (await request("/discovery/leaderboard?type=practice")).json();
    assert.deepEqual(empty, { results: [], total: 0 });
    const secondSet = { ...snapshot.studySets[0], id: "other-set", userId: "other", title: "Another subject" };
    snapshot.studySets.push(secondSet);
    snapshot.cards.push({ ...snapshot.cards[0], id: "other-card", setId: secondSet.id });
    snapshot.setLikes!.push({ id: "other-like", userId: "viewer", setId: secondSet.id, setType: "flashcards", createdAt: new Date().toISOString() });
    const rankedCreators = getLeaderboard(snapshot, "viewer", { type: "creators", period: "all", offset: 0, limit: 20 });
    assert.deepEqual(rankedCreators.results.map(row => [row.owner.id, row.rank, row.periodLikes]), [["owner", 1, 3], ["other", 2, 1]]);
    assert.equal(leaderboardCutoff("week", Date.parse("2026-12-20T12:00:00Z")), "2026-12-14T00:00:00.000Z");
    assert.equal(leaderboardCutoff("month", Date.parse("2026-12-20T12:00:00Z")), "2026-12-01T00:00:00.000Z");
  });

  assert.equal((await request("/sets/study/publication/flashcards", "owner", { ...publish, is_public: false })).status, 200);
  assert.equal((await request("/discovery/materials/flashcards/study")).status, 404);
  assert.equal((await request("/discovery/materials/flashcards/study/like", "viewer", { liked: true })).status, 404);
  assert.equal((await (await request("/discovery/search?q=cells&type=flashcards")).json()).total, 0);
  const afterUnpublishing = await (await request("/discovery/leaderboard")).json();
  assert.equal(afterUnpublishing.total, 1);
  assert.equal(afterUnpublishing.results[0].kind, "mock");
  const creatorsAfterUnpublishing = await (await request("/discovery/leaderboard?type=creators")).json();
  assert.equal(creatorsAfterUnpublishing.results[0].periodLikes, 1);
  assert.equal((await request("/discovery/materials/practice/study")).status, 200);
  assert.equal((await (await request("/discovery/users/owner")).json()).materials.length, 2);
  assert.equal((await (await request("/discovery/search?q=%25")).json()).total, 0);
  await t.test("like spam is rate limited per signed-in user", async () => {
    let response: Response | undefined;
    for (let i = 0; i < 30; i++) {
      response = await request("/discovery/materials/mock/study/like", "owner", { liked: true });
    }
    assert.equal(response?.status, 429);
  });
});
