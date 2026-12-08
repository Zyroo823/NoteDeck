import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { IssuedSprintRound, SprintSubmission } from "../src/types/sprint";

test("Sprint rewards through signed-in HTTP routes", async t => {
  const cwd = process.cwd();
  const directory = await mkdtemp(join(tmpdir(), "notedeck-sprint-"));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  process.chdir(directory);
  const store = await import("./store").finally(() => process.chdir(cwd));
  const { createApiApp } = await import("../server");
  const server = createApiApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise<void>(resolve => server.close(() => resolve())));
  const address = server.address();
  assert(address && typeof address !== "string");
  const origin = "http://127.0.0.1:" + address.port;
  async function request(path: string, cookie = "", method = "GET", body?: unknown) {
    return fetch(origin + "/api" + path, { method, headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify(body) });
  }
  const password = "sprint-fixture-password";
  async function signup(name: string) {
    const res = await request("/auth/signup", "", "POST", { name, email: name + "@example.test", password, acceptTerms: true });
    assert.equal(res.status, 201);
    return res.headers.get("set-cookie")!.split(";")[0];
  }
  const owner = await signup("rider"), other = await signup("visitor");
  const cards = Array.from({ length: 12 }, (_, index) => ({ term: "Stop " + index, definition: "A campus destination number " + index }));
  async function set(size: number) {
    const res = await request("/sets", owner, "POST", { title: "Campus", cards: cards.slice(0,size) });
    assert.equal(res.status, 201);
    return (await res.json()).set.id as string;
  }
  const id = await set(12);
  let now = Date.now();
  t.mock.timers.enable({ apis: ["Date"], now });
  // Move to noon on the next UTC day so timing assertions are independent of the host clock.
  now = Date.parse(new Date(now + 86400000).toISOString().slice(0, 10) + "T12:00:00Z");
  t.mock.timers.setTime(now);
  const advance = (ms: number) => { now += ms; t.mock.timers.setTime(now); };
  const start = (setId = id, cookie = owner) => request("/sprint/rounds", cookie, "POST", { setId });
  async function round(setId = id): Promise<IssuedSprintRound> {
    const res = await start(setId);
    assert.equal(res.status, 201);
    return res.json();
  }
  function correct(r: IssuedSprintRound, count: number): SprintSubmission[] {
    return r.gates.slice(0, count).map((gate, gateIndex) => {
      const answer = cards.find(card => card.definition === gate.prompt)!.term;
      return { gateIndex, choiceId: gate.choiceIds[gate.choices.indexOf(answer)], clientTimeMs: (gateIndex + 1) * 1000 };
    });
  }
  const finish = (r: IssuedSprintRound, answers: SprintSubmission[], cookie = owner) =>
    request("/sprint/rounds/" + r.roundId + "/finish", cookie, "POST", { answers, score: 9999, distance: 999999 });

  await t.test("rounds enforce ownership, limit open starts, and keep keys out of start and export", async () => {
    assert.equal((await start(id,"")).status, 401);
    assert.equal((await start(id,other)).status, 404);
    assert.equal((await start(await set(2))).status, 409);
    const opened = await round();
    const gate = opened.gates[0];
    assert.deepEqual(Object.keys(gate).sort(), ["choiceIds", "choices", "prompt", "readSeconds"]);
    assert.equal(new Set(gate.choiceIds).size, 3);
    assert.equal((await finish(opened, [], other)).status, 404);
    const exported = await (await request("/account/export", owner)).json();
    assert(exported.sprintRounds.some((r: {id: string}) => r.id === opened.roundId));
    assert(!JSON.stringify(exported).includes(gate.choiceIds[0]));
    assert.deepEqual((await (await request("/account/export",other)).json()).sprintRounds, []);
    await round(); await round(); await round();
    assert.equal((await finish(opened, [])).status, 404);
  });
  await t.test("impossible travel, disordered or duplicate gates, unknown choices and expired rounds receive no credit", async () => {
    const early = await round();
    const fast = await finish(early, [{ ...correct(early,1)[0], clientTimeMs: 99999999 }]);
    assert.equal(fast.status,422);
    assert.equal((await fast.json()).reason,"too_fast");
    for (const invalid of ["duplicate","wrong-gate","foreign-choice","order"]) {
      const r = await round();
      advance(90000);
      const answers = correct(r,2);
      if (invalid === "duplicate") answers[1].gateIndex = 0;
      if (invalid === "order") answers.reverse();
      if (invalid === "foreign-choice") answers[1].choiceId = crypto.randomUUID();
      if (invalid === "wrong-gate") answers[1].choiceId = answers[0].choiceId;
      const res = await finish(r, answers);
      assert.equal(res.status,400);
      assert.equal((await res.json()).points,0);
    }
    const stale = await round();
    advance(1800001);
    assert.equal((await finish(stale,correct(stale,1))).status,410);
    assert.equal((await (await request("/points",owner)).json()).balance,0);
  });
  await t.test("concurrent finish, retry and same-day improvements use one ledger credit each", async () => {
    const r = await round();
    advance(240000);
    const answers = correct(r,3);
    answers[2].choiceId = r.gates[2].choiceIds.find(id => id !== answers[2].choiceId)!;
    const responses = await Promise.all([finish(r,answers), finish(r,answers)]);
    assert.deepEqual(responses.map(response => response.status),[200,200]);
    const [receipt,retry] = await Promise.all(responses.map(response => response.json()));
    assert.deepEqual(receipt,retry);
    assert.deepEqual(await (await finish(r,answers)).json(), receipt);
    assert.deepEqual([receipt.points, receipt.correct, receipt.reached],[6,2,3]);
    const replay = await round();
    advance(240000);
    assert.equal((await (await finish(replay, correct(replay,1))).json()).points,0);
    const better = await round();
    advance(240000);
    assert.equal((await (await finish(better, correct(better,4))).json()).points,6);
    const capped = await round();
    advance(300000);
    assert.equal((await (await finish(capped, correct(capped,12))).json()).points,18);
    const wallet = await (await request("/points",owner)).json();
    assert.equal(wallet.balance,30);
    assert.equal(wallet.recent.filter((e: {sourceId:string})=>e.sourceId===r.roundId).length,1);
  });
  await t.test("repeated prompts count once and the shared cap permits a partial award", async () => {
    advance(86400000);
    const small = await set(3);
    const r = await round(small);
    advance(240000);
    const receipt = await (await finish(r,correct(r,5))).json();
    assert.deepEqual([receipt.correct,receipt.distinctCorrect,receipt.points],[5,3,9]);
    const db = await store.readDb();
    const userId = db.studySets.find(row=>row.id===id)!.userId;
    db.pointTransactions!.push({ id:"fixture",sourceId:"fixture", userId,setId:id,kind:"test_reward",
      amount:189,createdAt:new Date(now).toISOString() });
    await store.writeDb(db);
    const partial = await round();
    advance(240000);
    assert.equal((await (await finish(partial, correct(partial,3))).json()).points,2);
    const zero = await round();
    advance(90000);
    assert.equal((await (await finish(zero, correct(zero,2))).json()).points,0);
    assert.equal((await (await request("/points",owner)).json()).todayEarned,200);
  });
  await t.test("set and account deletion remove round records", async () => {
    const temp = await set(4);
    await round(temp);
    assert.equal((await request("/sets/"+temp,owner,"DELETE")).status,200);
    assert(!(await store.readDb()).sprintRounds?.some(r=>r.setId===temp));
    assert.equal((await request("/account",owner,"DELETE",{email:"rider@example.test",password})).status,200);
    assert.deepEqual((await store.readDb()).sprintRounds,[]);
  });
});
