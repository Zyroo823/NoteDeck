import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { AttemptView, AssessmentAnswer } from "../src/types/assessment";
import type { StudyProfile } from "../src/types/wallet";

test("assessment lifecycle through signed-in HTTP routes", async (t) => {
  const cwd = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), "notedeck-assessment-"));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  process.chdir(directory);
  const store = await import("./store").finally(() => process.chdir(cwd));
  const { createApiApp } = await import("../server");
  const server = createApiApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  async function request(path: string, cookie = "", method = "GET", body?: unknown, requestOrigin = origin) {
    return fetch(origin + "/api" + path, {
      method, headers: { Cookie: cookie, Origin: requestOrigin, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }
  const password = "test-fixture-password";
  async function signup(name: string) {
    const res = await request("/auth/signup", "", "POST", { name, email: name + "@example.test", password, acceptTerms: true });
    assert.equal(res.status, 201);
    return res.headers.get("set-cookie")!.split(";")[0];
  }
  const owner = await signup("Owner");
  const other = await signup("Other");
  const cards = [{ term: "First", definition: "One" }, { term: "Second", definition: "Two" }];
  async function saveTestFixture(id: string) {
    const db = await store.readDb();
    db.studySets.find(s => s.id === id)!.generatedTest = [
      { prompt: "Count one", choices: ["One", "Two", "Three", "Four"], correctIndex: 0 },
      { prompt: "Count two", choices: ["One", "Two", "Three", "Four"], correctIndex: 1 },
    ];
    await store.writeDb(db);
  }
  async function createSet(cookie: string, withTest = true) {
    const res = await request("/sets", cookie, "POST", { title: "Counting", cards });
    assert.equal(res.status, 201);
    const id: string = (await res.json()).set.id;
    if (withTest) await saveTestFixture(id);
    return id;
  }
  const setId = await createSet(owner, false);
  await t.test("custom practice mixes issue private typed answers and grade exact counts", async () => {
    const customOwner = await signup("CustomOwner");
    const response = await request("/sets", customOwner, "POST", { title: "Custom practice", cards: [...cards, { term: "Third", definition: "Three" }, { term: "Fourth", definition: "Four" }] });
    const id = (await response.json()).set.id;
    const startMix = (practiceMix: { multipleChoice: number; identification: number; trueFalse: number }) => request("/assessments", customOwner, "POST", { setId: id, practiceMix, format: "expanded" });
    assert.equal((await startMix({ multipleChoice: 5, identification: 0, trueFalse: 0 })).status, 400);
    const mix = { multipleChoice: 1, identification: 1, trueFalse: 2 };
    const started = await startMix(mix);
    assert.equal(started.status, 201);
    const view = await started.json() as AttemptView;
    assert.equal(view.questions.filter(q => q.kind === "multiple-choice").length, 1);
    assert.equal(view.questions.filter(q => q.kind === "identification").length, 1);
    assert.equal(view.questions.filter(q => q.kind === "true-false").length, 2);
    const typed = view.questions.find(q => q.kind === "identification")!;
    assert.deepEqual(typed.choices, []);
    assert(!JSON.stringify(typed).includes("acceptedTexts"));
    assert.deepEqual(await (await startMix({ multipleChoice: 0, identification: 4, trueFalse: 0 })).json(), view);
    const issued = (await store.readDb()).studySets.find(s => s.id === id)!.pendingAssessment!;
    const answers = issued.questions.map(q => q.kind === "identification" ? { questionId: q.id, text: q.acceptedTexts![0].toUpperCase() } : { questionId: q.id, choiceId: q.correctChoiceId });
    const submit = await request(`/assessments/${view.id}/submit`, customOwner, "POST", { answers });
    assert(submit.ok);
    const result = await submit.json() as AttemptView;
    assert.equal(result.result?.score, 4);
    assert.equal(result.result?.total, 4);
    assert.equal(result.result?.answers.find(a => a.questionId === typed.id)?.feedback?.correctChoice, issued.questions.find(q => q.id === typed.id)?.acceptedTexts?.[0]);
    for (const format of ["identification", "trueFalse", "multipleChoice"] as const) {
      const next = await startMix({ multipleChoice: 0, identification: 0, trueFalse: 0, [format]: 4 });
      assert.equal(next.status, 201);
      const attempt = await next.json() as AttemptView;
      const expected = format === "trueFalse" ? "true-false" : format === "multipleChoice" ? "multiple-choice" : format;
      assert(attempt.questions.every(q => q.kind === expected));
      const current = (await store.readDb()).studySets.find(s => s.id === id)!.pendingAssessment!;
      const selections = current.questions.map(q => q.kind === "identification" ? { questionId: q.id, text: q.acceptedTexts![0] } : { questionId: q.id, choiceId: q.correctChoiceId });
      assert((await request(`/assessments/${attempt.id}/submit`, customOwner, "POST", { answers: selections })).ok);
    }
  });
  const start = (cookie: string, id = setId) => request("/assessments", cookie, "POST", { setId: id });
  await t.test("a manual set has no Test until generated questions are saved", async () => {
    const response = await start(owner);
    assert.equal(response.status, 409);
    assert.match((await response.json()).error, /generated Test/i);
    assert.equal((await (await request("/sets/" + setId, owner)).json()).set.hasGeneratedTest, false);
    assert.equal((await (await request("/library", owner)).json()).sets.find((s: { id: string }) => s.id === setId).canStartTest, true);
  });
  await saveTestFixture(setId);
  async function open(cookie = owner, id = setId): Promise<AttemptView> {
    const res = await start(cookie, id);
    assert(res.ok, `start status ${res.status}`);
    return res.json();
  }
  const [attempt, concurrentStart] = await Promise.all([open(), open()]);
  const path = "/assessments/" + attempt.id;
  const submit = (cookie: string, answers: AssessmentAnswer[]) => request(path + "/submit", cookie, "POST", { answers });
  function selections(view: AttemptView, labels: string[]) {
    return view.questions.map((q, i) => ({ questionId: q.id, choiceId: q.choices.find(c => c.label === labels[i])!.id }));
  }
  await t.test("start resumes its issued questions and load keeps the key private", async () => {
    assert.deepEqual(concurrentStart, attempt);
    assert.deepEqual(await open(), attempt);
    assert.deepEqual(await (await request(path, owner)).json(), attempt);
    assert.equal(attempt.questions.length, 2);
    for (const q of attempt.questions) {
      assert.deepEqual(Object.keys(q).sort(), ["choices", "id", "prompt"]);
      assert.deepEqual(q.choices.map(c => c.label).sort(), ["Four", "One", "Three", "Two"]);
      for (const c of q.choices) assert.deepEqual(Object.keys(c).sort(), ["id", "label"]);
    }
    assert.equal(attempt.result, null);
  });
  const mixed = selections(attempt, ["One", "One"]);
  await t.test("assessment writes require the same origin", async () => {
    const foreign = "https://different.example.test";
    assert.equal((await request("/assessments", owner, "POST", { setId }, foreign)).status, 403);
    assert.equal((await request(path + "/submit", owner, "POST", { answers: mixed }, foreign)).status, 403);
  });
  await t.test("only the signed-in owner can start, load or submit", async () => {
    assert.equal((await start("")).status, 401);
    assert.equal((await start(other)).status, 404);
    for (const [cookie, status] of [["", 401], [other, 404]] as const) {
      assert.equal((await request(path, cookie)).status, status);
      assert.equal((await submit(cookie, mixed)).status, status);
    }
  });
  await t.test("malformed or stale selections cannot complete an attempt", async () => {
    const otherRun = await open(other, await createSet(other));
    const stale = selections(otherRun, ["One", "Two"]);
    for (const answers of [[], mixed.slice(1), [...mixed, mixed[0]], [mixed[0], mixed[0]], stale,
      [{ ...mixed[0], choiceId: mixed[1].choiceId }, mixed[1]], [{ ...mixed[0], choiceId: 7 }, mixed[1]]]) {
      assert.equal((await request(path + "/submit", owner, "POST", { answers })).status, 400);
    }
    assert.equal((await request(path + "/submit", owner, "POST", { answers: mixed, score: 200 })).status, 400);
    assert.equal((await (await request(path, owner)).json()).result, null);
  });
  await t.test("grade the issued questions after a set edit and replay a completion once", async () => {
    assert.equal((await request("/sets/" + setId, owner, "PATCH", {
      title: "Updated", cards: [{ term: "New", definition: "Different" }],
    })).status, 200);
    const replies = await Promise.all([submit(owner, mixed), submit(owner, [...mixed].reverse())]);
    assert(replies.every(res => res.ok));
    const completed: AttemptView = await replies[0].json();
    assert.deepEqual(await replies[1].json(), completed);
    assert.deepEqual(await (await request(path, owner)).json(), completed);
    assert.equal(completed.result?.score, 1);
    assert.equal(completed.result.total, 2);
    assert.deepEqual(completed.result.answers.map(a => a.isCorrect), [true, false]);
    assert.equal((await submit(owner, selections(attempt, ["One", "Two"]))).status, 409);
    const history = (await (await request("/sets/" + setId, owner)).json()).attempts;
    assert.equal(history.filter((row: {id: string}) => row.id === attempt.id).length, 1);
    assert.deepEqual((await open()).questions.map(q => q.prompt), ["Count one", "Count two"]);
  });
  await t.test("old history survives, the retired endpoint cannot append scores, export withholds keys", async () => {
    // Load an old-format history entry as it would exist in a restored backup.
    const db = await store.readDb();
    const userId = db.studySets.find(s => s.id === setId)!.userId;
    const legacy = { id: "legacy", userId, setId, attemptType: "practice_test" as const,
      score: 3, total: 5, createdAt: "2026-01-05T00:00:00.000Z" };
    db.quizAttempts.push(legacy);
    await store.writeDb(db);
    assert.equal((await request("/attempts", owner, "POST", { setId, score: 99, total: 99 })).status, 410);
    const detail = await (await request("/sets/" + setId, owner)).json();
    const older = detail.attempts.find((row: {id: string}) => row.id === "legacy");
    assert.equal(older.score, 3);
    assert.equal(older.verified, false);
    assert.equal(older.label, "Practice Test");
    const exported = await (await request("/account/export", owner)).json();
    assert(!JSON.stringify([detail, exported]).includes("correctChoiceId"));
    assert.equal(exported.quizAttempts.length, 2);
    assert.deepEqual(exported.quizAttempts.find((a: {id: string}) => a.id === "legacy"), legacy);
    assert.equal(exported.assessments.length, 2);
    assert.deepEqual(exported.assessments.find((a: {id: string}) => a.id === attempt.id).result.answers.map((a: AssessmentAnswer) => a.choiceId), mixed.map(a => a.choiceId));
  });
  await t.test("score bounds and deletion of a set with open and completed attempts", async () => {
    const id = await createSet(other);
    for (const [labels, score] of [[["Two", "One"], 0], [["One", "Two"], 2]] as const) {
      const run = await open(other, id);
      const res = await request("/assessments/" + run.id + "/submit", other, "POST", { answers: selections(run, [...labels]) });
      assert.equal((await res.json()).result.score, score);
    }
    const pending = await open(other, id);
    assert.equal((await request("/sets/" + id, other, "DELETE")).status, 200);
    assert.equal((await request("/assessments/" + pending.id, other)).status, 404);
    const exported = await (await request("/account/export", other)).json();
    assert(exported.assessments.every((a: AttemptView) => a.setId !== id && a.setId !== setId));
  });
  await t.test("an expired attempt can be replaced and saved questions survive card deletion", async () => {
    const id = await createSet(other);
    const run = await open(other, id);
    const db = await store.readDb();
    db.studySets.find(s => s.id === id)!.pendingAssessment!.startedAt = "2000-01-01T00:00:00Z";
    await store.writeDb(db);
    const old = "/assessments/" + run.id;
    assert.equal((await request(old, other)).status, 410);
    assert.equal((await request(old + "/submit", other, "POST", { answers: selections(run, ["One", "Two"]) })).status, 410);
    const fresh = await open(other, id);
    assert.notEqual(fresh.id, run.id);
    assert.equal((await request(old, other)).status, 404);
    assert.equal((await request(old + "/submit", other, "POST", { answers: selections(run, ["One", "Two"]) })).status, 404);
    assert.deepEqual(await (await request("/assessments/" + fresh.id, other)).json(), fresh);
    const detail = await (await request("/sets/" + id, other)).json();
    for (const card of detail.cards) assert.equal((await request("/cards/" + card.id, other, "DELETE")).status, 200);
    const completed = await request("/assessments/" + fresh.id + "/submit", other, "POST", { answers: selections(fresh, ["One", "Two"]) });
    assert.equal((await completed.json()).result.score, 2);
    assert.equal((await open(other, id)).source, "generated-test");
    assert.equal((await start(other, await createSet(other, false))).status, 409);
    await request("/sets/" + id, other, "DELETE");
  });
  await t.test("a saved generation issues private source-based Test questions and grades them", async (caseContext) => {
    const editing = {
      title: "Orbit", cards: [{ term: "Satellite", definition: "An object that orbits another object." }],
      study_guide: { summary: "Natural satellites orbit other objects.", key_concepts: [{ heading: "Orbit", bullets: ["The Moon orbits Earth."] }], important_terms: ["Satellite"] },
    };
    const sampleQuestion = { prompt: "Source question", choices: ["Earth", "Mars", "Saturn", "Jupiter"], correctIndex: 0 };
    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "fixture-only";
    caseContext.after(() => {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousKey;
    });
    const realFetch = globalThis.fetch;
    const notes = "The Moon is Earth's natural satellite. It moves around Earth in an orbit.";
    let serviceCalls = 0;
    let rejectedQuizBatch = false;
    let latestPracticeInput = "";
    caseContext.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin === origin) return realFetch(input, init);
      assert.equal(url.hostname, "generativelanguage.googleapis.com");
      const body = String(init?.body);
      serviceCalls++;
      let output: object;
      if (body.includes("Read this entire section")) {
        assert(body.includes("natural satellite"));
        output = { cards: [{ ...editing.cards[0], evidence: "natural satellite" }] };
      } else if (body.includes("Audit this section")) {
        output = { cards: [{ term: "Orbit", definition: "The path an object follows around another object.", evidence: "around Earth in an orbit" }] };
      } else if (body.includes("Organize the extracted terms")) {
        output = { title: editing.title, study_guide: editing.study_guide };
      } else {
        const count = Number(body.match(/Write exactly (\d+) distinct/)?.[1]);
        latestPracticeInput = body;
        assert(count > 0);
        const questions = Array.from({ length: count }, (_, n) => ({
          ...sampleQuestion, prompt: `Source question ${serviceCalls}.${n}`, explanation: "The Moon orbits Earth.",
        }));
        if (!rejectedQuizBatch) {
          rejectedQuizBatch = true;
          questions[0].choices = ["Earth", " earth ", "Mars", "Saturn"];
        }
        output = { questions };
      }
      return Response.json({ candidates: [{
        content: { parts: [{ text: JSON.stringify(output) }] }, finishReason: "STOP",
      }] });
    });
    const queued = await request("/generate", owner, "POST", { text: notes });
    assert.equal(queued.status, 202);
    const jobPath = "/generate/" + (await queued.json()).jobId;
    let preview = await (await request(jobPath, owner)).json();
    for (let poll = 0; poll < 20 && preview.job.status === "processing"; poll++) {
      await new Promise(resolve => setTimeout(resolve, 25));
      preview = await (await request(jobPath, owner)).json();
    }
    assert.equal(preview.job.status, "done");
    assert.equal(serviceCalls, 5);
    assert.deepEqual(preview.job.previewResult.cards.map(({ term }: { term: string }) => term), ["Satellite", "Orbit"]);
    assert.equal(preview.job.generatedTest, undefined);
    assert(!JSON.stringify(preview).includes("correctIndex"));
    const saved = await request(jobPath + "/save", owner, "POST", { title: editing.title, study_guide: editing.study_guide, generatedTest: [{ ...sampleQuestion, correctIndex: 1 }] });
    assert.equal(saved.status, 201);
    const { setId: generatedSet } = await saved.json();
    assert.equal((await start(other, generatedSet)).status, 404);
    const detail = await (await request("/sets/" + generatedSet, owner)).json();
    assert.equal(detail.set.generatedTest, undefined);
    assert.equal(detail.set.hasGeneratedTest, true);
    assert.equal(detail.set.practiceQuizReady, true);
    const run = await open(owner, generatedSet);
    assert.equal(run.source, "generated-test");
    assert.equal(run.questions.length, 2);
    assert(run.questions.every(q => q.prompt.startsWith("Source question")));
    assert(!JSON.stringify(run).includes("correct"));
    const answers = selections(run, run.questions.map((_, i) => i % 3 === 1 ? "Mars" : "Earth"));
    const response = await request("/assessments/" + run.id + "/submit", owner, "POST", { answers });
    const completed: AttemptView = await response.json();
    assert.equal(completed.result?.score, 1);
    assert.equal(completed.result.total, 2);
    assert.equal(completed.result.pointsEarned, 1);
    assert.deepEqual(await (await request("/assessments/" + run.id + "/submit", owner, "POST", {
      answers,
    })).json(), completed);
    const invalid = await request("/assessments", owner, "POST", { setId: generatedSet, mode: "test", format: "expanded", questionCount: 3 });
    assert.equal(invalid.status, 400);
    const shorter = await request("/assessments", owner, "POST", { setId: generatedSet, mode: "test", format: "expanded", questionCount: 1 });
    assert.equal((await shorter.json()).questions.length, 1);
    const edited = await request("/cards/" + detail.cards[0].id, owner, "PATCH", { term: "Satellite", definition: "A body that circles a planet." });
    assert.equal(edited.status, 200);
    assert.equal((await (await request("/sets/" + generatedSet, owner)).json()).set.practiceQuizReady, false);
    assert.equal((await request("/sets/" + generatedSet + "/practice-test", owner, "POST")).status, 201);
    assert.match(latestPracticeInput, /A body that circles a planet/);
    assert(!latestPracticeInput.includes("It moves around Earth in an orbit."));

    const learner = await signup("LongPractice");
    const cards = Array.from({ length: 70 }, (_, index) => ({
      term: `Concept ${index + 1}`, definition: `Definition for concept ${index + 1}.`,
    }));
    const created = await request("/sets", learner, "POST", { title: "Long Practice Test", cards });
    assert.equal(created.status, 201);
    const { set: { id: longSetId } } = await created.json();
    const priorCalls = serviceCalls;
    assert.equal((await request(`/sets/${longSetId}/practice-test`, learner, "POST")).status, 201);
    assert.equal(serviceCalls - priorCalls, 5);
    assert.match(latestPracticeInput, /Concept 70: Definition for concept 70/);
    assert(!latestPracticeInput.includes("Concept 1:"));
    const started = await request("/assessments", learner, "POST", { setId: longSetId, mode: "test", format: "expanded" });
    assert.equal(started.status, 201);
    const longRun: AttemptView = await started.json();
    assert.equal(longRun.questions.length, 70);
    const scored = await request(`/assessments/${longRun.id}/submit`, learner, "POST", {
      answers: selections(longRun, longRun.questions.map(() => "Earth")),
    });
    assert.equal(scored.status, 201);
    assert.equal((await scored.json()).result.score, 70);
    const profile = await (await request("/profile", owner)).json();
    assert(profile.wallet.transactions.some((entry: { sourceId: string; amount: number }) =>
      entry.sourceId === run.id && entry.amount === 1));
    const history = (await (await request("/sets/" + generatedSet, owner)).json()).attempts;
    assert.equal(history[0].label, "Test");
    const inbox = (await (await request("/notifications", owner)).json()).notifications;
    const notification = inbox.find((entry: { id: string }) => entry.id === `quiz:${run.id}`);
    assert.equal(notification.title, "Test completed");
    assert.equal(notification.assessmentMode, "test");
    assert(!JSON.stringify(await (await request("/account/export", owner)).json()).includes("correctIndex"));
  });
  await t.test("a Mock Test has its own attempt and reveals feedback after grading", async (caseContext) => {
    const id = await createSet(owner);
    assert.equal((await request("/sets/" + id + "/cards", owner, "POST", {
      term: "Ordinal numbers", definition: "Ordinal numbers describe positions in a sequence.",
    })).status, 201);
    const ordinary = await open(owner, id);
    const mockPath = "/sets/" + id + "/mock-test";
    const makeMock = (cookie: string) => request(mockPath, cookie, "POST", {});
    const openMock = () => request("/assessments", owner, "POST", { setId: id, mode: "mock" });
    assert.equal((await makeMock("")).status, 401);
    assert.equal((await makeMock(other)).status, 404);
    assert.equal((await request(mockPath, owner, "POST", {}, "https://different.example.test")).status, 403);
    assert.equal((await openMock()).status, 409);
    const originalKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "fixture-only";
    caseContext.after(() => {
      if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = originalKey;
    });
    const realFetch = globalThis.fetch;
    let calls = 0;
    let currentSource = "First";
    let nextReply: "invalid" | "ok" | "wait" = "invalid";
    let notifyProviderReceived!: () => void;
    let completeProvider!: () => void;
    const providerReceived = new Promise<void>(resolve => { notifyProviderReceived = resolve; });
    const releaseProvider = new Promise<void>(resolve => { completeProvider = resolve; });
    caseContext.mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin === origin) return realFetch(input, init);
      assert.equal(url.hostname, "generativelanguage.googleapis.com");
      assert(String(init?.body).includes(currentSource));
      calls++;
      if (nextReply === "wait") {
        notifyProviderReceived();
        await releaseProvider;
      }
      const question = { prompt: "Which choice best applies in scenario", choices: ["A", "B", "C", "D"], correctIndex: 1, explanation: "Private reasoning for the correct choice." };
      const count = Number(String(init?.body).match(/Write exactly (\d+) distinct/)?.[1]);
      assert(Number.isInteger(count) && count > 0, "Quiz batch must request a specific count.");
      const questions = Array.from({ length: count }, (_, n) => ({ ...question, prompt: `${question.prompt} ${calls}.${n}?` }));
      const output = nextReply === "invalid" ? { questions: [{ ...question, correctIndex: -1 }] } : { questions };
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(output) }] }, finishReason: "STOP" }] });
    });
    assert.equal((await makeMock(owner)).status, 502);
    assert.equal((await openMock()).status, 409);
    nextReply = "ok";
    assert.equal((await makeMock(owner)).status, 201);
    assert.equal((await makeMock(owner)).status, 200);
    assert.equal(calls, 6);
    const run: AttemptView = await (await openMock()).json();
    assert.equal(run.source, "mock-test");
    assert.equal(run.questions.length, 50);
    assert.notEqual(run.id, ordinary.id);
    assert.equal((await open(owner, id)).id, ordinary.id);
    const url = "/assessments/" + run.id;
    assert.equal((await request(url, other)).status, 404);
    const unpublished = await Promise.all(["/account/export", "/sets/" + id, url].map(async path => (await request(path, owner)).text()));
    assert(unpublished.every(value => !value.includes("Private reasoning") && !value.includes("correctIndex") && !value.includes("correctChoiceId")));
    const answers = selections(run, run.questions.map(() => "B"));
    const feedbackPath = url + "/feedback";
    assert.equal((await request(feedbackPath, other, "POST", { answers: [answers[0]] })).status, 404);
    const checked = await request(feedbackPath, owner, "POST", { answers: [answers[0]] });
    assert.equal(checked.status, 201);
    const checkedView: AttemptView = await checked.json();
    assert.equal(checkedView.result, null);
    assert.equal(checkedView.lockedAnswers?.length, 1);
    assert.equal(checkedView.lockedAnswers?.[0].isCorrect, true);
    assert.deepEqual((await (await request(url, owner)).json()).lockedAnswers, checkedView.lockedAnswers);
    const changedAnswers = selections(run, ["A", ...run.questions.slice(1).map(() => "B")]);
    const retry = await request(feedbackPath, owner, "POST", { answers: [changedAnswers[0]] });
    assert.equal(retry.status, 200);
    assert.deepEqual((await retry.json()).lockedAnswers, checkedView.lockedAnswers);
    assert.equal((await request(url + "/submit", owner, "POST", { answers: changedAnswers })).status, 409);
    assert.equal((await request(url + "/submit", other, "POST", { answers })).status, 404);
    const completed = await (await request(url + "/submit", owner, "POST", { answers })).json();
    assert.equal(completed.result.score, 50);
    assert.equal(completed.result.pointsEarned, 100);
    assert.equal(completed.result.answers[1].feedback.correctChoice, "B");
    assert.equal(completed.result.answers[1].feedback.explanation, "Private reasoning for the correct choice.");
    assert.deepEqual(await (await request(url + "/submit", owner, "POST", { answers })).json(), completed);
    const detail = await (await request("/sets/" + id, owner)).json();
    assert.equal(detail.attempts.filter((a: { id: string, attemptType: string }) => a.id === run.id && a.attemptType === "mock_test").length, 1);
    assert.equal(detail.set.hasMockTest, true);
    assert.equal(detail.set.mockQuizReady, true);
    const inbox = await (await request("/notifications", owner)).json();
    assert(inbox.notifications.some((entry: { id: string; title: string }) => entry.id === `quiz:${run.id}` && entry.title === "Mock Test completed"));
    const home = await (await request("/home", owner)).json();
    assert.equal(home.jumpBackIn.find((entry: { id: string }) => entry.id === id).lastAssessmentMode, "mock");
    const retake: AttemptView = await (await openMock()).json();
    const wrongAnswers = selections(retake, ["A", ...retake.questions.slice(1).map(() => "B")]);
    const wrongView: AttemptView = await (await request(`/assessments/${retake.id}/feedback`, owner, "POST", { answers: [wrongAnswers[0]] })).json();
    assert.equal(wrongView.lockedAnswers?.[0].isCorrect, false);
    assert.equal(wrongView.lockedAnswers?.[0].feedback?.correctChoice, "B");
    assert.equal((await (await request(`/assessments/${retake.id}/submit`, owner, "POST", { answers: wrongAnswers })).json()).result.score, 49);
    for (const card of detail.cards) assert.equal((await request("/cards/" + card.id, owner, "DELETE")).status, 200);
    const library = await (await request("/library", owner)).json();
    assert.equal(library.sets.find((entry: { id: string }) => entry.id === id).canMockTest, true);
    const oldDifficultyBank = await store.readDb();
    delete oldDifficultyBank.studySets.find(set => set.id === id)!.mockQuizVersion;
    await store.writeDb(oldDifficultyBank);
    const blocked = await request("/assessments", owner, "POST", { setId: id, mode: "mock", format: "expanded" });
    assert.equal(blocked.status, 409, "refresh a saved 50-question bank from the old difficulty policy");
    assert.deepEqual(await (await request(url, owner)).json(), completed, "the completed quiz stays available");

    const changedId = await createSet(other);
    const changedPath = "/sets/" + changedId;
    const db = await store.readDb();
    currentSource = "Saved original study notes";
    db.studySets.find(s => s.id === changedId)!.studySource = { text: currentSource + " about two points on a number line.", truncated: false };
    await store.writeDb(db);
    nextReply = "wait";
    const building = request(changedPath + "/mock-test", other, "POST", {});
    try {
      await Promise.race([providerReceived, building.then(() => { throw new Error("Mock Test request returned without calling the provider."); })]);
      assert.equal((await request(changedPath, other, "DELETE")).status, 200);
    } finally {
      completeProvider();
    }
    assert.equal((await building).status, 404);
    assert.equal((await request(changedPath, other)).status, 404);
  });
  await t.test("the wallet grants only daily improvements and buys and equips atomically", async (caseContext) => {
    const learner = await signup("Wallet");
    const buy = (itemId: string) => request("/profile/cosmetics/purchase", learner, "POST", { itemId });
    const equip = (itemId: string) => request("/profile/cosmetics/equip", learner, "PATCH", { itemId });
    const getProfile = async (cookie = learner): Promise<StudyProfile> => {
      const res = await request("/profile", cookie);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
      return res.json();
    };
    assert.equal((await request("/profile")).status, 401);
    assert.equal((await request("/profile/cosmetics/purchase", "", "POST", { itemId: "orbit" })).status, 401);
    assert.equal((await request("/profile/cosmetics/purchase", learner, "POST", { itemId: "orbit", price: 0 })).status, 400);
    assert.equal((await request("/profile/cosmetics/purchase", learner, "POST", { itemId: "orbit" }, "https://foreign.example")).status, 403);
    assert.equal((await equip("orbit")).status, 403);
    assert.equal((await buy("orbit")).status, 409);
    assert.equal((await buy("missing")).status, 404);
    assert.equal((await equip("missing")).status, 404);
    for (const [path, method] of [["purchase", "POST"], ["equip", "PATCH"]]) {
      const response = await request("/profile/cosmetics/" + path, learner, method, { itemId: "jade", kind: "frame" });
      assert.equal(response.status, 400);
    }
    const free = await (await equip("jade")).json() as StudyProfile;
    assert.equal(free.equipped.avatar, "jade");
    assert.equal((await (await request("/auth/me", learner)).json()).user.avatarId, "jade");
    assert.equal(free.cosmetics.filter(item => item.owned).length, 3);
    assert.equal(free.wallet.availablePoints, 0);

    const testSet = await createSet(learner);
    async function earn(id: string, labels = ["One", "Two"]) {
      const run = await open(learner, id);
      const res = await request(`/assessments/${run.id}/submit`, learner, "POST", { answers: selections(run, labels) });
      assert(res.ok);
      return (await res.json() as AttemptView).result!.pointsEarned;
    }
    assert.equal(await earn(testSet, ["Two", "One"]), 10);
    assert.equal(await earn(testSet), 35);
    assert.equal(await earn(testSet), 0);
    for (const expected of [45, 45, 45, 20, 0]) {
      assert.equal(await earn(await createSet(learner)), expected);
    }
    assert.equal((await getProfile()).wallet.lifetimePoints, 200);
    const competing = await Promise.all([buy("orbit"), buy("bloom")]);
    assert.deepEqual(competing.map(res => res.status).sort(), [200, 409]);
    const winner = competing[0].ok ? "orbit" : "bloom";
    const price = winner === "orbit" ? 100 : 125;
    assert.equal((await buy(winner)).status, 200);
    const equipped = await (await equip(winner)).json() as StudyProfile;
    assert.equal(equipped.equipped.avatar, winner);
    assert.equal(equipped.wallet.availablePoints, 200 - price);
    assert.equal(equipped.wallet.lifetimePoints, 200);
    assert.equal(equipped.wallet.level, 3);
    assert.equal(equipped.wallet.transactions.filter(entry => entry.kind === "purchase").length, 1);
    assert.equal((await getProfile(other)).wallet.transactions.some(entry => entry.id === equipped.wallet.transactions[0].id), false);

    assert.equal((await request("/sets/" + testSet, learner, "DELETE")).status, 200);
    const exported = await (await request("/account/export", learner)).json();
    assert.equal(exported.wallet.availablePoints, 200 - price);
    assert.equal(exported.equippedCosmetics.avatar, winner);
    assert.deepEqual(exported.wallet.transactions, equipped.wallet.transactions);
    assert(exported.ownedCosmetics.includes(winner));

    const laterSet = await createSet(learner);
    const nextDay = new Date(Date.now() + 24 * 60 * 60 * 1000);
    caseContext.mock.timers.enable({ apis: ["Date"], now: nextDay });
    assert.equal(await earn(laterSet), 45);
    caseContext.mock.timers.setTime(nextDay.getTime() + 24 * 60 * 60 * 1000);
    assert.equal(await earn(laterSet), 45);
    assert.equal((await buy("afterglow")).status, 200);
    assert.equal((await (await equip("afterglow")).json()).equipped.cover, "afterglow");
    const reset = await request("/profile/cosmetics/equip", learner, "PATCH", { reset: "cover" });
    const resetProfile: StudyProfile = await reset.json();
    assert.equal(reset.status, 200);
    assert.equal(resetProfile.equipped.cover, undefined);
    assert.equal(resetProfile.cosmetics.find(item => item.id === "afterglow")?.owned, true);
    assert.equal(resetProfile.wallet.lifetimePoints, 290);
    caseContext.mock.timers.reset();

    assert.equal((await request("/account", learner, "DELETE", { email: "wallet@example.test", password })).status, 200);
    const remaining = await store.readDb();
    assert(!remaining.pointTransactions?.some(entry => resetProfile.wallet.transactions.some(owned => owned.id === entry.id)));
  });
  await t.test("historical purchases and equipment survive reload and removed slots resolve to defaults", async () => {
    const cookie = await signup("Legacy");
    const db = await store.readDb();
    const user = db.users.find(entry => entry.email === "legacy@example.test")!;
    const original = { cover: "afterglow", frame: "halo", avatar: "orbit" };
    user.equippedCosmetics = original;
    const createdAt = "2026-01-01T00:00:00.000Z";
    (db.pointTransactions ??= []).push({ id: "historical-earn", userId: user.id, setId: "legacy-set",
      sourceId: "legacy-quiz", kind: "test_reward", amount: 405, createdAt });
    for (const [id, name, price] of [["afterglow", "Afterglow", 130], ["halo", "Halo", 175], ["orbit", "Orbit", 100]] as const) {
      db.pointTransactions.push({ id: "historical-" + id, userId: user.id, sourceId: id, itemName: name,
        kind: "purchase", amount: -price, createdAt });
    }
    await store.writeDb(db);
    const read = async (): Promise<StudyProfile> => (await request("/profile", cookie)).json();
    const before = await read();
    assert.deepEqual(before.equipped, original);
    assert.equal(before.wallet.availablePoints, 0);
    for (const id of Object.values(original)) assert.equal(before.cosmetics.find(item => item.id === id)?.owned, true);

    const snapshot = await store.readDb();
    snapshot.users.find(entry => entry.id === user.id)!.equippedCosmetics = { ...original, avatar: "retired", frame: "unknown" };
    await store.writeDb(snapshot);
    const after = await read();
    assert.deepEqual(after.equipped, { avatar: "ink", cover: "afterglow" });
    assert.deepEqual(after.wallet, before.wallet);
    assert.deepEqual(after.cosmetics, before.cosmetics);
    const session = (await (await request("/auth/me", cookie)).json()).user;
    assert.equal(session.avatarId, "ink");
    assert.equal(session.frameId, undefined);
  });

  await t.test("verified Match rounds use the profile wallet and replay one saved receipt", async context => {
    const learner = await signup("Arcade");
    const cardList = Array.from({length:6}, (_, i) => ({term:"Term "+i, definition:"Definition "+i}));
    const newSet = async (size: number) => (await (await request("/sets",learner,"POST",{title:"Arcade",cards:cardList.slice(0,size)})).json()).set.id as string;
    const id = await newSet(6);
    let now = Date.now();
    context.mock.timers.enable({apis:["Date"],now});
    const advance = (ms: number) => { now += ms; context.mock.timers.setTime(now); };
    const start = (setId = id, cookie = learner) => request("/match/rounds",cookie,"POST",{setId});
    async function round(setId = id) {
      const response = await start(setId);
      assert.equal(response.status,201);
      const body = await response.json() as {roundId:string;tiles:{tileId:string;pairId:string}[]};
      const moves = [...new Set(body.tiles.map(t => t.pairId))].map(pair => {
        const [left,right] = body.tiles.filter(t => t.pairId === pair);
        return {a:left.tileId,b:right.tileId};
      });
      return {id:body.roundId,moves};
    }
    type Round = Awaited<ReturnType<typeof round>>;
    const finish = (r:Round, moves = r.moves, cookie = learner) => request("/match/rounds/"+r.id+"/finish",cookie,"POST",{moves});
    const readLimit = process.env.DAILY_MATCH_POINTS_CAP;
    const readSetLimit = process.env.MATCH_ROUNDS_PER_SET_PER_DAY;
    context.after(() => {
      if (readLimit === undefined) delete process.env.DAILY_MATCH_POINTS_CAP; else process.env.DAILY_MATCH_POINTS_CAP = readLimit;
      if (readSetLimit === undefined) delete process.env.MATCH_ROUNDS_PER_SET_PER_DAY; else process.env.MATCH_ROUNDS_PER_SET_PER_DAY = readSetLimit;
    });
    process.env.DAILY_MATCH_POINTS_CAP = "300";
    process.env.MATCH_ROUNDS_PER_SET_PER_DAY = "3";
    assert.equal((await start(id,other)).status,404);
    assert.equal((await start(id,"")).status,401);
    assert.equal((await request("/assessments",learner,"POST",{setId:id,mode:"match"})).status,410);
    const first = await round();
    assert.equal((await finish(first,first.moves,other)).status,404);
    assert.equal((await finish({...first,id:"missing"})).status,404);
    const fast = await (await finish(first)).json();
    assert.equal(fast.awardedReason,"too_fast"); assert.equal(fast.points,0);
    const paid = await round();
    advance(6000);
    const concurrent = await Promise.all([finish(paid),finish(paid)]);
    assert.deepEqual(concurrent.map(r=>r.status),[200,200]);
    const [receipt,retry] = await Promise.all(concurrent.map(r=>r.json()));
    assert.deepEqual(receipt,retry);
    assert.equal(receipt.points,130); assert.equal(receipt.bestCombo,6);
    assert.equal(receipt.balance,130);
    const profile = await (await request("/profile",learner)).json() as StudyProfile;
    assert.equal(profile.wallet.availablePoints,130);
    assert.equal(profile.wallet.transactions.filter(t=>t.sourceId===paid.id).length,1);
    await request("/profile/cosmetics/purchase",learner,"POST",{itemId:"moonrise"});
    assert.deepEqual(await (await finish(paid)).json(),receipt);
    assert.equal((await finish(paid,paid.moves.slice(1))).status,409);
    const points = await (await request("/points",learner)).json();
    assert.equal(points.balance,100); assert.equal(points.todayEarned,130);
    const partial = await round(); advance(6000);
    const capped = await (await finish(partial)).json();
    assert.equal(capped.points,70); assert.equal(capped.awardedReason,"daily_cap");
    const zero = await round(); advance(6000);
    assert.equal((await (await finish(zero)).json()).points,0);
    advance(86400_000);
    process.env.DAILY_MATCH_POINTS_CAP = "80";
    process.env.MATCH_ROUNDS_PER_SET_PER_DAY = "1";
    const fresh = await round(); advance(6000);
    const newDay = await (await finish(fresh)).json();
    assert.equal(newDay.points,80); assert.equal(newDay.todayEarned,80);
    const limited = await round(); advance(6000);
    assert.equal((await (await finish(limited)).json()).awardedReason,"set_limit");
    const small = await round(await newSet(3)); advance(3000);
    assert.equal((await (await finish(small)).json()).awardedReason,"small_set");
    for (const invalid of ["missing","unknown","reuse"]) {
      const game = await round(); advance(6000);
      const moves = game.moves.slice(1);
      if (invalid === "unknown") moves.push({a:crypto.randomUUID(),b:game.moves[0].b});
      if (invalid === "reuse") moves.push(game.moves[1]);
      const response = await finish(game,moves);
      assert.equal(response.status,400); assert.equal((await response.json()).points,0);
      assert.equal((await finish(game)).status,409);
    }
    const expired = await round(); advance(30*60000);
    assert.equal((await finish(expired)).status,410);
    const oldest = await round(); await round(); await round(); await round();
    assert.equal((await finish(oldest)).status,410);
    const exported = await (await request("/account/export",learner)).json();
    assert(exported.matchRounds.some((r:{id:string})=>r.id===paid.id));
    assert(!JSON.stringify(exported.matchRounds).includes(paid.moves[0].a));
    assert.equal((await request("/account",learner,"DELETE",{email:"arcade@example.test",password})).status,200);
    assert(!(await store.readDb()).matchRounds?.some(r=>r.id===paid.id));
    context.mock.timers.reset();
  });
  await t.test("account deletion removes assessment evidence and preserves another learner's open attempt", async () => {
    assert.equal((await request("/account", owner, "DELETE", { email: "owner@example.test", password })).status, 200);
    assert.equal((await request(path, owner)).status, 401);
    const remaining = await store.readDb();
    assert(!JSON.stringify(remaining).includes(attempt.id));
    assert(!JSON.stringify(remaining).includes(setId));
    const exported = await (await request("/account/export", other)).json();
    assert.equal(exported.assessments.length, 1);
  });

  await t.test("Mock Test preparation recovers from a Gemini timeout and a Flash-Lite overload", async (context) => {
    const learner = await signup("MockFallback");
    const cards = Array.from({ length: 12 }, (_, index) => ({
      term: `Term ${index + 1}`, definition: `Definition ${index + 1}`,
    }));
    const created = await request("/sets", learner, "POST", { title: "Mock Test flashcards", cards });
    assert.equal(created.status, 201);
    const { set } = await created.json();

    const previousKey = process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEY = "mock-test-fixture-key";
    context.after(() => {
      if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
      else process.env.GEMINI_API_KEY = previousKey;
    });
    const fetch = globalThis.fetch;
    const models: string[] = [];
    let question = 0;
    context.mock.method(globalThis, "fetch", async (input: string | URL, init?: RequestInit) => {
      const url = new URL(input);
      if (url.hostname !== "generativelanguage.googleapis.com") return fetch(input, init);
      const model = url.pathname.split("/").at(-1)!.split(":")[0];
      models.push(model);
      if (model === "gemini-3.5-flash") throw new DOMException("Request timed out", "AbortError");
      if (model !== "gemini-3.5-flash-lite") {
        return Response.json({ error: { code: 404, status: "NOT_FOUND", message: "Model unavailable" } }, { status: 404 });
      }
      if (models.length === 2) {
        return Response.json({ error: { code: 503, status: "UNAVAILABLE", message: "Model overloaded" } }, { status: 503 });
      }
      const { generationConfig } = JSON.parse(String(init?.body));
      const count = generationConfig.responseJsonSchema.properties.questions.minItems;
      const questions = Array.from({ length: count }, () => ({
        prompt: `Question ${++question}`, choices: ["A", "B", "C", "D"],
        correctIndex: 0, explanation: "Supported by the source.",
      }));
      return Response.json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ questions }) }] } }] });
    });

    const prepared = await request(`/sets/${set.id}/mock-test`, learner, "POST");
    const preparation = await prepared.json();
    assert.equal(prepared.status, 201, preparation.error);
    assert.equal(preparation.ready, true);
    const issued = await request("/assessments", learner, "POST", { setId: set.id, mode: "mock", format: "expanded" });
    assert.equal(issued.status, 201);
    const view: AttemptView = await issued.json();
    assert.equal(view.questions.length, 50);
    assert.deepEqual(models, ["gemini-3.5-flash", ...Array(5).fill("gemini-3.5-flash-lite")]);

    const smallSetId = await createSet(learner, false);
    const tooFew = await request(`/sets/${smallSetId}/mock-test`, learner, "POST", { mockTestType: "identification" });
    assert.equal(tooFew.status, 422);
    assert.match((await tooFew.json()).error, /10 distinct flashcard terms/);

    for (const mockTestType of ["identification", "situational"]) {
      const variant = await request(`/sets/${set.id}/mock-test`, learner, "POST", { mockTestType });
      assert.equal(variant.status, 201, (await variant.json()).error);
    }
    const detail = await (await request(`/sets/${set.id}`, learner)).json();
    assert.deepEqual(detail.set.readyMockTypes, ["mixed", "identification", "situational"]);
    assert.equal(detail.set.pendingMockType, "mixed");
    assert.equal(detail.set.mockTestVariants, undefined);

    const startIdentification = () => request("/assessments", learner, "POST", {
      setId: set.id, mode: "mock", format: "expanded", mockTestType: "identification",
    });
    assert.equal((await startIdentification()).status, 409);
    const completed = await request(`/assessments/${view.id}/submit`, learner, "POST", {
      answers: selections(view, view.questions.map(() => "A")),
    });
    assert.equal(completed.status, 201);
    const next = await startIdentification();
    assert.equal(next.status, 201);
    const identification: AttemptView = await next.json();
    assert.equal(identification.questions.length, 50);
    assert.equal(identification.questions[0].prompt, "Question 51");
  });

  await t.test("short quizzes keep their issued questions and award the correct fraction of full points", async () => {
    const learner = await signup("ShortQuiz");
    const id = await createSet(learner);
    const startWith = (questionCount: number) => request("/assessments", learner, "POST", { setId: id, questionCount });
    assert.equal((await startWith(0)).status, 400);
    assert.equal((await startWith(11)).status, 400);
    const shortened: AttemptView = await (await startWith(1)).json();
    assert.equal(shortened.questions.length, 1);
    assert.deepEqual(await (await startWith(10)).json(), shortened);

    const complete = async (view: AttemptView, expectedStatus = 201) => {
      const answers = selections(view, view.questions.map(({ prompt }) => prompt === "Count one" ? "One" : "Two"));
      const response = await request(`/assessments/${view.id}/submit`, learner, "POST", { answers });
      assert.equal(response.status, expectedStatus);
      return (await response.json() as AttemptView).result!;
    };
    const shortResult = await complete(shortened);
    assert.equal(shortResult.total, 1);
    assert.equal(shortResult.pointsEarned, 22);
    assert.deepEqual(await complete(shortened, 200), shortResult);
    const full: AttemptView = await (await startWith(10)).json();
    assert.equal(full.questions.length, 2);
    assert.equal((await complete(full)).pointsEarned, 23);
  });
});
