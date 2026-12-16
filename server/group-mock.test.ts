import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { AssessmentQuestion } from "../src/types/assessment";
import type { GroupMockView } from "../src/types/groupMock";

test("group Mock Test shares one quiz and awards ranked bonuses once", async context => {
  const cwd = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), "notedeck-group-mock-"));
  context.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5 }));
  process.chdir(directory);
  const store = await import("./store").finally(() => process.chdir(cwd));
  const { createApiApp } = await import("../server");
  const app = createApiApp().listen(0, "127.0.0.1");
  await once(app, "listening");
  context.after(() => new Promise<void>(resolve => app.close(() => resolve())));
  const address = app.address();
  assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  let now = Date.now();
  context.mock.method(Date, "now", () => now);
  const key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "group-mock-test-key";
  context.after(() => {
    if (key === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = key;
  });
  const fetch = globalThis.fetch;
  let questionNumber = 0;
  context.mock.method(globalThis, "fetch", async (input: string, init?: RequestInit) => {
    if (new URL(input).hostname !== "generativelanguage.googleapis.com") return fetch(input, init);
    const count = JSON.parse(String(init?.body)).generationConfig.responseJsonSchema.properties.questions.minItems;
    const questions = Array.from({ length: count }, () => ({
      prompt: `Question ${++questionNumber}`,
      choices: ["Correct", "Wrong", "Other", "Distractor"], correctIndex: 0, explanation: "Fixture.",
    }));
    return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ questions }) }] } }] });
  });
  async function api(path: string, cookie = "", body?: unknown) {
    return globalThis.fetch(origin + "/api" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }
  async function signup(name: string) {
    const response = await api("/auth/signup", "", {
      name, email: name + "@example.test", password: "group-mock-password", acceptTerms: true,
    });
    assert.equal(response.status, 201);
    return response.headers.get("set-cookie")!.split(";")[0];
  }
  const host = await signup("Host");
  const first = await signup("First");
  const fastest = await signup("Fastest");
  const winner = await signup("Winner");
  const outsider = await signup("Outsider");
  const set = await api("/sets", host, { title: "Group study material", cards: [{ term: "Term", definition: "Definition" }] });
  const setId: string = (await set.json()).set.id;
  const create = await api("/study-groups", host, { name: "Group practice" });
  const groupId: string = (await create.json()).groupId;
  const groupPath = `/study-groups/${groupId}`;
  const { inviteCode } = (await (await api(groupPath, host)).json()).group;
  for (const player of [first, fastest, winner]) {
    assert.equal((await api("/study-groups/join", player, { code: inviteCode })).status, 200);
  }

  const path = groupPath + "/mock-round";
  const createInput = { action: "create", setId, mockTestType: "situational", minutes: 1 };
  async function getRound(cookie: string, withQuestions = false): Promise<GroupMockView> {
    const response = await api(path + (withQuestions ? "?questions=1" : ""), cookie);
    assert.equal(response.status, 200);
    return (await response.json()).round;
  }
  assert.equal((await api(path, outsider)).status, 404);
  assert.equal((await api(path, first, createInput)).status, 403);
  const lobbyResponse = await api(path, host, createInput);
  assert.equal(lobbyResponse.status, 200);
  const lobby: GroupMockView = (await lobbyResponse.json()).round;
  assert.equal(lobby.status, "lobby");
  assert.equal((await getRound(host, true)).questions, undefined);
  const act = (cookie: string, action: string, roundId = lobby.id) => api(path, cookie, { action, roundId });
  assert.equal((await act(host, "start")).status, 409);
  for (const player of [host, first, fastest, winner]) assert.equal((await act(player, "join")).status, 200);
  assert.equal((await act(first, "start")).status, 403);
  assert.equal((await act(host, "start")).status, 200);
  const questions = (await getRound(host, true)).questions!;
  assert.equal(questions.length, 50);
  assert.deepEqual((await getRound(winner, true)).questions, questions);
  assert.equal((await getRound(winner)).questions, undefined);
  assert.equal(JSON.stringify(questions).includes("correctChoiceId"), false);
  assert.equal(JSON.stringify(questions).includes("explanation"), false);
  const submit = (cookie: string, score: number, items: AssessmentQuestion[] = questions, roundId = lobby.id) =>
    api(path, cookie, { action: "submit", roundId, answers: items.map((question, index) => ({
      questionId: question.id, choiceId: question.choices.find(choice => choice.label === (index < score ? "Correct" : "Wrong"))!.id,
    })) });
  assert.equal((await submit(fastest, 49)).status, 200);
  now += 1000;
  assert.equal((await submit(first, 49)).status, 200);
  assert.equal((await submit(host, 10)).status, 200);
  assert.equal((await getRound(winner)).leaderboard, undefined);
  const completed = await submit(winner, 50);
  assert.equal(completed.status, 200);
  const results = await getRound(winner);
  assert.deepEqual(results.leaderboard?.map(({ name, score, bonus }) => [name, score, bonus]), [
    ["Winner", 50, 30], ["Fastest", 49, 20], ["First", 49, 10], ["Host", 10, 0],
  ]);
  assert.equal((await submit(winner, 10)).status, 200);
  assert.deepEqual((await getRound(first)).leaderboard, results.leaderboard);
  assert.equal((await (await api("/points", winner)).json()).balance, 30);

  const next: GroupMockView = (await (await api(path, host, createInput)).json()).round;
  for (const player of [host, first]) assert.equal((await act(player, "join", next.id)).status, 200);
  assert.equal((await act(host, "start", next.id)).status, 200);
  const newQuestions = (await getRound(host, true)).questions!;
  assert.notEqual(questions[0].prompt, newQuestions[0].prompt);
  assert.equal((await getRound(winner, true)).questions, undefined);
  assert.equal((await submit(winner, 50, newQuestions, next.id)).status, 403);
  assert.equal((await submit(first, 45, newQuestions, next.id)).status, 200);
  now += 60_000;
  const expired = await getRound(host);
  assert.equal(expired.status, "closed");
  assert.equal(expired.leaderboard?.length, 1);
  assert.equal((await submit(host, 50, newQuestions, next.id)).status, 409);
  assert.equal((await (await api("/points", first)).json()).balance, 40);
  const db = await store.readDb();
  assert.equal(db.pointTransactions?.filter(row => row.kind === "group_mock_bonus").length, 4);
});
