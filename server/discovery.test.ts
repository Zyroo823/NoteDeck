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
    { id: "owner", name: "Biology Learner", email: "private-owner@example.test", createdAt: "2025-09-15T00:00:00.000Z", equippedCosmetics: { avatar: "jade", frame: "midnight-orbitals" } },
    { id: "viewer", name: "Viewer", email: "private-viewer@example.test", createdAt: "now" },
    { id: "other", name: "Other learner", email: "other@example.test", createdAt: "now" },
    ...[1, 2, 3].map(index => ({ id: `reporter-${index}`, name: `Reporter ${index}`, email: `reporter-${index}@example.test`, createdAt: "2026-01-01T00:00:00.000Z" })),
    { id: "admin", name: "Moderator", email: "admin@example.test", createdAt: "now", role: "admin" },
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
  const request = (path: string, who = "viewer", body?: unknown, method = body ? "PATCH" : "GET") => fetch(origin + "/api" + path, {
    method, headers: { Origin: origin, Cookie: who ? token(who) : "", "Content-Type": "application/json" },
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
  const header = await (await request("/discovery/users/owner?section=header")).json();
  const materials = await (await request("/discovery/users/owner?section=materials")).json();
  assert.deepEqual(header.profile, profile.profile);
  assert.equal(header.totalLikes, profile.totalLikes);
  assert.equal(header.materials, undefined);
  assert.deepEqual(header.materialCounts, { flashcards: 1, practice: 1, mock: 1 });
  assert.deepEqual(materials, { materials: profile.materials });
  const empty = await (await request("/discovery/users/viewer?section=materials")).json();
  assert.deepEqual(empty, { materials: [] });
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

  await t.test("saves are private, independent, unique by kind and playable", async () => {
    const save = (kind: string, who = "viewer", body: unknown = {}) => request(`/discovery/materials/${kind}/study/save`, who, body, "POST");
    assert.equal((await save("flashcards")).status, 404);
    assert.equal((await request("/sets/study/publication/flashcards", "owner", publish)).status, 200);
    assert.equal((await save("flashcards", "")).status, 401);
    assert.equal((await save("flashcards", "owner")).status, 403);
    assert.equal((await save("flashcards", "viewer", { ownerId: "owner" })).status, 400);
    const concurrent = await Promise.all([save("flashcards"), save("flashcards")]);
    const [first, second] = await Promise.all(concurrent.map(async response => {
      assert.equal(response.status, 200);
      return response.json();
    }));
    assert.equal(first.savedSetId, second.savedSetId);
    assert.equal(first.saveCount, 1);
    const practice = await (await save("practice")).json();
    const savedMock = await (await save("mock")).json();
    assert.equal(new Set([first.savedSetId, practice.savedSetId, savedMock.savedSetId]).size, 3);
    const anotherCopy = await (await save("flashcards", "other")).json();
    assert.equal(anotherCopy.saveCount, 2);
    const detail = await (await request("/discovery/materials/flashcards/study")).json();
    assert.equal(detail.saveCount, 2);
    assert.equal(detail.savedSetId, first.savedSetId);
    assert.equal(detail.likeCount, 2);
    assert.equal((await request(`/sets/${first.savedSetId}`, "other")).status, 404);
    assert.equal((await request(`/discovery/materials/flashcards/${first.savedSetId}`, "other")).status, 404);
    const snapshot = await readDb();
    const original = snapshot.studySets.find(set => set.id === "study")!;
    const copies = snapshot.studySets.filter(set => set.userId === "viewer");
    assert.equal(copies.length, 3);
    for (const copy of copies) {
      assert.equal(copy.savedFrom?.setId, "study");
      assert.equal(copy.savedFrom?.ownerName, "Biology Learner");
      assert.equal(copy.publications, undefined);
      assert.equal(copy.studySource, undefined);
      assert.equal(copy.folderId, null);
    }
    const copiedCard = snapshot.cards.find(card => card.setId === first.savedSetId)!;
    assert.notEqual(copiedCard.id, "card");
    assert.equal(copiedCard.isStarred, false);
    assert.equal(copiedCard.masteryStatus, "new");
    assert.equal(snapshot.cards.some(card => card.setId === practice.savedSetId || card.setId === savedMock.savedSetId), false);
    assert.deepEqual(copies.find(set => set.id === practice.savedSetId)?.generatedTest, original.generatedTest);
    assert.deepEqual(copies.find(set => set.id === savedMock.savedSetId)?.mockTest, original.mockTest);
    original.title = "Edited original";
    original.generatedTest![0].prompt = "Edited question";
    snapshot.cards.find(card => card.id === "card")!.term = "Edited term";
    await writeDb(snapshot);
    assert.equal((await request("/sets/study/publication/flashcards", "owner", { ...publish, is_public: false })).status, 200);
    const ownCopy = await (await request(`/sets/${first.savedSetId}`)).json();
    assert.equal(ownCopy.set.title, "Cells");
    assert.equal(ownCopy.cards[0].term, "Cell");
    assert.equal(ownCopy.set.savedFrom.ownerName, "Biology Learner");
    const library = await (await request("/library")).json();
    assert(library.sets.find((set: { id: string }) => set.id === practice.savedSetId).canStartTest);
    const attempt = await request("/assessments", "viewer", { setId: practice.savedSetId, mode: "test", format: "expanded" }, "POST");
    assert.equal(attempt.status, 201);
    const attemptData = await attempt.json();
    assert(attemptData.questions.some((question: { prompt: string }) => question.prompt === "Question 0"));
    assert.equal((await request("/assessments", "viewer", { setId: savedMock.savedSetId, mode: "mock", format: "expanded" }, "POST")).status, 201);
  });

  await t.test("one report per user, five distinct reports hide a publication, and only admins can review", async () => {
    const report = (kind: string, who = "viewer", body: unknown = { reason: "Spam", note: "Review this" }) => request(`/discovery/reports/${kind}/${kind === "users" ? "owner" : "study"}`, who, body, "POST");
    const adminPath = "/admin/public-content-reports";
    assert.equal((await request("/sets/study/publication/flashcards", "owner", publish)).status, 200);
    assert.equal((await report("flashcards", "")).status, 401);
    assert.equal((await report("guides")).status, 400);
    assert.equal((await report("flashcards", "viewer", { reason: "invalid" })).status, 400);
    assert.equal((await report("flashcards", "viewer", { reason: "Spam", note: "a".repeat(1001) })).status, 400);
    assert.equal((await report("users")).status, 201);
    assert.equal((await report("users")).status, 409);
    const profile = await (await request("/discovery/users/owner")).json();
    assert.equal(profile.profile.email, undefined);
    assert.equal(profile.totalLikes, 3);
    assert.equal(profile.reported, true);
    assert.equal(profile.joinedAt, "2025-09-15T00:00:00.000Z");
    const concurrent = await Promise.all([report("flashcards"), report("flashcards")]);
    assert.deepEqual(concurrent.map(response => response.status).sort(), [201, 409]);
    for (const who of ["other", "reporter-1", "reporter-2"]) assert.equal((await report("flashcards", who)).status, 201);
    assert.equal((await request("/discovery/materials/flashcards/study")).status, 200);
    assert.equal((await report("flashcards", "reporter-3")).status, 201);
    assert.equal((await request("/discovery/materials/flashcards/study")).status, 404);
    assert.equal((await request("/discovery/materials/flashcards/study", "admin")).status, 200);
    assert.equal((await (await request("/discovery/search?q=edited&type=flashcards")).json()).total, 0);
    assert.equal((await (await request("/discovery/leaderboard?type=flashcards")).json()).total, 0);
    assert.equal((await request(adminPath)).status, 403);
    const { reports } = await (await request(adminPath, "admin")).json();
    assert.equal(reports.length, 6);
    const profileReport = reports.find((row: { targetType: string }) => row.targetType === "users");
    const setReport = reports.find((row: { targetType: string }) => row.targetType === "flashcards");
    const review = (id: string, action: string, who = "admin") => request(`${adminPath}/${id}`, who, { action }, "POST");
    assert.equal((await review(setReport.id, "dismiss", "viewer")).status, 403);
    assert.equal((await review(profileReport.id, "unpublish")).status, 400);
    assert.equal((await review(setReport.id, "dismiss")).status, 200);
    assert.equal((await request("/discovery/materials/flashcards/study")).status, 200);
    assert.equal((await report("flashcards")).status, 409);
    const remaining = (await (await request(adminPath, "admin")).json()).reports.find((row: { targetType: string }) => row.targetType === "flashcards");
    assert.equal((await review(remaining.id, "unpublish")).status, 200);
    assert.equal((await request("/discovery/materials/flashcards/study")).status, 404);
    assert.equal((await request("/discovery/materials/mock/study")).status, 200);
    assert.equal((await review(profileReport.id, "dismiss")).status, 200);
    const resolved = await readDb();
    assert.equal(resolved.reports?.filter(row => row.status === "unpublished").length, 4);
    assert.equal(resolved.reports?.filter(row => row.status === "open").length, 0);
    let limited: Response | undefined;
    for (let index = 0; index < 11; index++) limited = await report("mock", "reporter-3");
    assert.equal(limited?.status, 429);
  });
});
