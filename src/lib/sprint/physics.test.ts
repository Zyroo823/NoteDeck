import assert from "node:assert/strict";
import test from "node:test";
import { advanceFrame, applyAction, createRunner, speedAt, stepRunner, type Obstacle, type Runner } from "./physics";

function travel(runner: Runner, frames: number, obstacles: readonly Obstacle[] = []): Runner {
  for (let i = 0; i < frames; i++) runner = advanceFrame(runner, 1000 / 60, obstacles);
  return runner;
}

test("one jump clears a low hurdle, while staying in its lane on the ground ends the run", () => {
  const hurdle: Obstacle = { kind: "hurdle", lane: 0, start: 4 };
  let jumping = applyAction(createRunner(), "jump");
  let standing = createRunner();
  for (let frame = 0; frame < 60; frame++) {
    jumping = advanceFrame(jumping, 1000 / 60, [hurdle]);
    standing = advanceFrame(standing, 1000 / 60, [hurdle]);
  }
  assert.equal(jumping.crash, null);
  assert.equal(jumping.height, 0);
  assert.ok(jumping.distance > 14);
  assert.equal(standing.crash, "hurdle");
  assert.ok(Math.abs(standing.distance - 3.6) < 1e-8);
});

test("a jump peaks near 1.76 m and a single held jump cannot clear a second hurdle after landing", () => {
  const jumping = applyAction(createRunner(), "jump");
  const apex = travel(jumping, 23);
  assert.ok(Math.abs(apex.height - 1.763) < 0.005);
  assert.deepEqual(applyAction(apex, "jump"), apex);
  assert.ok(travel(jumping, 45).height > 0);
  assert.equal(travel(jumping, 46).height, 0);
  const result = travel(jumping, 90, [
    { kind: "hurdle", lane: 0, start: 4 },
    { kind: "hurdle", lane: 0, start: 16 },
  ]);
  assert.equal(result.crash, "hurdle");
  assert.ok(result.distance > 15);
});

test("descending below the top of a hurdle after passing its front still crashes", () => {
  const result = travel(applyAction(createRunner(), "jump"), 60, [{ kind: "hurdle", lane: 0, start: 9.2 }]);
  assert.equal(result.crash, "hurdle");
  assert.ok(result.distance > 9.2 && result.distance < 10);
  assert.ok(Math.abs(result.height - 0.55) < 1e-8);
});

test("a timed slide clears a gantry; standing and jumping into it both crash", () => {
  const gantry: Obstacle = { kind: "gantry", lane: 0, start: 4 };
  const sliding = travel(applyAction(createRunner(), "slide"), 60, [gantry]);
  assert.equal(sliding.crash, null);
  assert.equal(sliding.slideRemaining, 0);
  assert.equal(travel(createRunner(), 60, [gantry]).crash, "gantry");
  const highJump = travel(applyAction(createRunner(), "jump"), 60, [{ ...gantry, start: 5.7 }]);
  assert.equal(highJump.crash, "gantry");
  assert.ok(highJump.height > 1.65);
});

test("standing back up before the far end of a gantry crashes inside its beam", () => {
  const result = travel(applyAction(createRunner(), "slide"), 60, [{ kind: "gantry", lane: 0, start: 7 }]);
  assert.equal(result.crash, "gantry");
  assert.ok(result.distance > 7 && result.distance < 10);
  assert.equal(result.slideRemaining, 0);
});

test("down in the air fast-falls, starts a fresh slide on touchdown, then stands", () => {
  const airborne = travel(applyAction(createRunner(), "jump"), 10);
  const falling = applyAction(airborne, "slide");
  assert.ok(falling.verticalVelocity < 0);
  assert.equal(falling.slideRemaining, 0);
  let landed = falling;
  while (landed.height > 0) landed = stepRunner(landed, []);
  assert.ok(landed.tick - falling.tick < 18);
  assert.ok(landed.slideRemaining > 0.59 && landed.slideRemaining <= 0.6);
  assert.equal(applyAction(landed, "jump"), landed);
  assert.equal(travel(landed, 37).slideRemaining, 0);
});

test("shuttles and freight carts block a standing, jumping or sliding runner", () => {
  for (const kind of ["shuttle", "cart"] as const) {
    for (const runner of [createRunner(), applyAction(createRunner(), "jump"), applyAction(createRunner(), "slide")]) {
      const result = travel(runner, 60, [{ kind, lane: 0, start: 4 }]);
      assert.equal(result.crash, kind);
      assert.equal(advanceFrame(applyAction(result, "right"), 100, []), result);
    }
  }
});

test("moving sideways into the back of a shuttle or cart hits it until the tail has cleared", () => {
  for (const [kind, tail] of [["shuttle", 13], ["cart", 4.4]] as const) {
    const obstacle: Obstacle = { kind, lane: 1, start: 2 };
    for (const [distance, reason] of [[tail - 0.8, kind], [tail + 0.41, null]] as const) {
      const changing = applyAction({ ...createRunner(), distance }, "right");
      const result = travel(changing, 20, [obstacle]);
      assert.equal(result.crash, reason);
      if (reason) {
        assert.ok(result.distance > obstacle.start && result.distance < tail + 0.4);
        assert.ok(Math.abs(result.x - 0.48) < 1e-8);
      }
    }
  }
});

test("a lane request is not an instant dodge, and the outer lanes clamp further moves", () => {
  const changing = applyAction(createRunner(), "right");
  assert.deepEqual([changing.x, changing.lane], [0, 1]);
  assert.equal(applyAction(changing, "right").lane, 1);
  assert.equal(applyAction(createRunner(-1), "left").lane, -1);
  const result = advanceFrame(changing, 100, [{ kind: "cart", lane: 0, start: 0.65 }]);
  assert.equal(result.crash, "cart");
  assert.ok(result.x > 0 && result.x < 0.52);
  assert.equal(travel(changing, 30, [{ kind: "cart", lane: 0, start: 1.5 }]).crash, null);
});

test("a 100 ms frame cannot skip a whole hurdle at maximum speed", () => {
  const start = { ...createRunner(), distance: 1000 };
  const obstacles: Obstacle[] = [{ kind: "hurdle", lane: 0, start: 1000.8 }];
  const delayed = advanceFrame(start, 100, obstacles);
  let regular = start;
  for (let i = 0; i < 12; i++) regular = advanceFrame(regular, 1000 / 120, obstacles);
  assert.deepEqual(delayed, regular);
  assert.equal(delayed.crash, "hurdle");
  assert.ok(Math.abs(delayed.distance - 1000.4) < 1e-8);
  assert.ok(advanceFrame(start, 100, []).distance > 1002); // A single endpoint check would miss it.
});

test("speed grows with distance, caps at 24 m/s, and a suspension consumes at most 12 ticks", () => {
  assert.equal(speedAt(0), 14);
  assert.equal(speedAt(250), 17);
  assert.equal(speedAt(2000), 24);
  const start = { ...createRunner(), distance: 1000 };
  assert.ok(Math.abs(travel(start, 60).distance - 1024) < 1e-8);
  const delayed = advanceFrame(start, 20_000, []);
  assert.equal(delayed.tick, 12);
  assert.deepEqual(delayed, advanceFrame(start, 100, []));
  assert.equal(advanceFrame(delayed, 0, []), delayed);
});

test("30, 60 and 144 Hz presentation give the same fixed-step trajectory", () => {
  function simulate(hz: number) {
    let runner = applyAction(applyAction(createRunner(), "right"), "jump");
    for (let frame = 0; frame < hz * 2; frame++) runner = advanceFrame(runner, 1000 / hz, []);
    assert.equal(runner.tick, 240);
    assert.ok(runner.fractionalTick < 1e-9);
    return { ...runner, fractionalTick: 0 };
  }
  assert.deepEqual(simulate(30), simulate(60));
  assert.deepEqual(simulate(60), simulate(144));
});

test("input between ticks waits for a boundary and replays identically across frame rates", () => {
  // This contact occurs 2 ms into the first tick. A jump requested at 6 ms is too late.
  const hazard: Obstacle[] = [{ kind: "hurdle", lane: 0, start: 0.428 }];
  const partial = advanceFrame(createRunner(), 7, hazard, [{ offsetMs: 6, action: "jump" }]);
  assert.equal(partial.verticalVelocity, 0);
  const hit = advanceFrame(partial, 3, hazard);
  assert.equal(hit.crash, "hurdle");
  assert.equal(hit.height, 0);
  const events = [
    { time: 19, action: "left" }, { time: 113, action: "jump" },
    { time: 208, action: "right" }, { time: 313, action: "slide" },
    { time: 807, action: "right" }, { time: 1117, action: "jump" },
  ] as const;
  function replay(hz: number) {
    let runner = createRunner();
    for (let frame = 0; frame < hz * 2; frame++) {
      const start = frame * 1000 / hz;
      const end = (frame + 1) * 1000 / hz;
      const inputs = events.filter(e => start <= e.time && e.time < end)
        .map(e => ({ offsetMs: e.time - start, action: e.action }));
      runner = advanceFrame(runner, end - start, [], inputs);
    }
    return runner;
  }
  assert.deepEqual(replay(30), replay(60));
  assert.deepEqual(replay(60), replay(144));
});
