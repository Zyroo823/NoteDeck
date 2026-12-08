import assert from "node:assert/strict";
import test from "node:test";
import { createCourse, lanes, nextSection, obstacleChunks, placeChunk, type CourseSection, type ObstacleChunk } from "./course";
import { applyAction, createRunner, obstacleEnd, stepRunner } from "./physics";
import { findPassage } from "./passability";
import { advanceSprint, startSprint } from "./run";

function sequence(seed: number, count: number): CourseSection[] {
  let cursor = createCourse(seed);
  const sections: CourseSection[] = [];
  for (let i = 0; i < count; i++) {
    const { section, next } = nextSection(cursor);
    sections.push(section);
    cursor = next;
  }
  return sections;
}

test("a seed reproduces the course, including every obstacle position and gate line", () => {
  assert.deepEqual(sequence(0, 100), sequence(0, 100));
  assert.deepEqual(sequence(0xffffffff, 100), sequence(0xffffffff, 100));
  assert.notDeepEqual(sequence(93, 100), sequence(94, 100));
});

test("obstacle-only runs keep the introductions and recovery space and emit no study gates", () => {
  let cursor = createCourse(17, "obstacles");
  const lessons: string[] = [];
  for (let i = 0; i < 100; i++) {
    const { section, next } = nextSection(cursor);
    assert.equal(section.kind, "obstacles");
    if (i < 4) lessons.push(section.chunkId);
    assert.equal(next.nextStart, Math.max(...section.obstacles.map(obstacleEnd)) + 22);
    cursor = next;
  }
  assert.deepEqual(lessons, ["library-hurdle", "platform-gantry", "parked-shuttle", "freight-cart"]);
  assert.deepEqual(startSprint(17, undefined, "obstacles").gates, []);
});

test("every authored chunk has a replayable passage from each lane at 14 and 24 m/s", () => {
  for (const chunk of obstacleChunks) {
    // Split the 22 m between neighbours: enter halfway through the gap and return to ground by the next midpoint.
    const obstacles = placeChunk(chunk, 11);
    const finish = Math.max(...obstacles.map(obstacleEnd)) + 11;
    for (const speed of [14, 24]) {
      for (const lane of lanes) {
        const context = [chunk.id, lane, speed].join(" / ");
        const passage = findPassage(chunk, lane, speed);
        assert.ok(passage, context);
        for (let i = 1; i < passage.length; i++) assert.ok(passage[i].tick - passage[i - 1].tick >= 18, context);
        let runner = createRunner(lane);
        let input = 0;
        while (!runner.crash && runner.distance < finish) {
          while (passage[input]?.tick === runner.tick) runner = applyAction(runner, passage[input++].action);
          runner = stepRunner(runner, obstacles, speed);
        }
        assert.equal(runner.crash, null, context);
        assert.equal(input, passage.length, context);
        assert.equal(runner.height, 0, context);
        assert.equal(runner.slideRemaining, 0, context);
        assert.ok(Math.abs(runner.x - runner.lane) < 0.01, context);
      }
    }
  }
});

test("four single-hazard lessons precede the first mixed pattern", () => {
  for (const seed of [0, 1, 92]) {
    const chunks = sequence(seed, 8).filter(s => s.kind === "obstacles");
    assert.deepEqual(chunks.slice(0, 4).map(s => s.obstacles.map(o => o.kind)), [
      ["hurdle"], ["gantry"], ["shuttle"], ["cart"],
    ]);
    assert.ok(chunks[4].obstacles.length > 1);
  }
});

test("every lane is clear throughout the approach, gate line and recovery, across chunk boundaries", () => {
  for (const seed of [0, 711, 0xffffffff]) {
    const sections = sequence(seed, 180);
    for (let i = 1; i < sections.length - 1; i++) {
      const section = sections[i];
      const before = sections[i - 1], after = sections[i + 1];
      if (section.kind === "obstacles" && before.kind === "obstacles") {
        const first = Math.min(...section.obstacles.map(o => o.start));
        assert.ok(Math.abs(first - Math.max(...before.obstacles.map(obstacleEnd)) - 22) < 1e-8);
      }
      if (section.kind !== "gate") continue;
      assert.equal(before.kind, "obstacles");
      assert.equal(after.kind, "obstacles");
      const tail = Math.max(...before.obstacles.map(obstacleEnd));
      const nextFront = Math.min(...after.obstacles.map(o => o.start));
      assert.ok(Math.abs(section.approachStart - tail - 32) < 1e-8);
      assert.ok(Math.abs(nextFront - section.line - 29) < 1e-8);
      for (const other of sections) {
        if (other.kind === "gate") continue;
        for (const o of other.obstacles) {
          assert.ok(obstacleEnd(o) + 0.4 < section.approachStart || o.start - 0.4 > section.line + 28);
        }
      }
    }
  }
});

test("gate approaches buy six seconds at running speed and can reserve more for long text", () => {
  for (const start of [140, 790, 1000]) {
    const cursor = { ...createCourse(6), sectionIndex: 2, nextStart: start };
    for (const seconds of [6, 10]) {
      const { section, next } = nextSection(cursor, () => seconds);
      assert.equal(section.kind, "gate");
      assert.equal(section.index, 0);
      let runner = { ...createRunner(), distance: section.approachStart };
      for (let i = 0; i < seconds * 120; i++) runner = stepRunner(runner, []);
      assert.ok(runner.distance <= section.line + 1e-8);
      // A short prompt at starting speed should not inherit a ten-second, maximum-speed approach.
      if (seconds === 6) assert.ok(section.line - runner.distance < 9);
      assert.ok(next.nextStart > section.line + 28);
    }
  }
});

test("the live course reserves its first reading window using the issued gate's duration", () => {
  const ordinary = startSprint(93);
  const longer = startSprint(93, index => index === 0 ? 10 : 6);
  assert.deepEqual(ordinary.obstacles, longer.obstacles);
  assert.equal(ordinary.gates[0].approachStart, longer.gates[0].approachStart);
  assert.ok(longer.gates[0].line > ordinary.gates[0].line + 50);
});

test("the seeded run streams its course, accepts an input once and stops at the first collision", () => {
  const seed = 37;
  const original = startSprint(seed);
  assert.equal(original.runner.lane, 0);
  assert.ok(original.obstacles.some(o => o.kind === "hurdle" && o.start === 42));
  let straight = original, left = advanceSprint(original, 0, [{ offsetMs: 0, action: "left" }]);
  for (let i = 0; i < 300 && !left.runner.crash; i++) {
    straight = advanceSprint(straight, 100);
    left = advanceSprint(left, 100);
  }
  assert.equal(straight.runner.crash, "hurdle");
  assert.equal(left.runner.crash, "shuttle");
  assert.ok(left.runner.distance > 200);
  assert.ok(left.cursor.sectionIndex > original.cursor.sectionIndex);
  assert.equal(advanceSprint(left, 100, [{ offsetMs: 10, action: "right" }]), left);
  assert.deepEqual(original, startSprint(seed));
});

test("a gesture 80 ms into a 100 ms frame cannot undo an earlier crash", () => {
  const start = startSprint(37);
  const nearHurdle = { ...start, runner: { ...start.runner, distance: 40.65 } };
  const early = advanceSprint(nearHurdle, 100, [{ offsetMs: 0, action: "left" }]);
  const late = advanceSprint(nearHurdle, 100, [{ offsetMs: 80, action: "left" }]);
  assert.equal(early.runner.crash, null);
  assert.equal(late.runner.crash, "hurdle");
  assert.ok(Math.abs(late.runner.distance - 41.6) < 1e-8);
  assert.deepEqual(late, advanceSprint(advanceSprint(nearHurdle, 80), 20, [{ offsetMs: 0, action: "left" }]));
});

test("the validator can switch behind a cart while the neighboring shuttle is still alongside", () => {
  const staggered: ObstacleChunk = { id: "staggered", rows: [
    { offset: 0, lanes: ["shuttle", "cart", null] },
    { offset: 12, lanes: [null, null, "shuttle"] },
  ] };
  for (const speed of [14, 24]) assert.ok(findPassage(staggered, 1, speed));
});

test("a solid wall and a forced slide immediately followed by a forced jump fail validation", () => {
  const wall: ObstacleChunk = { id: "wall", rows: [{ offset: 0, lanes: ["cart", "shuttle", "cart"] }] };
  const trapped: ObstacleChunk = { id: "trapped", rows: [
    { offset: 0, lanes: ["shuttle", "gantry", "cart"] },
    { offset: 1, lanes: ["shuttle", "hurdle", "cart"] },
  ] };
  for (const speed of [14, 24]) {
    for (const lane of lanes) {
      assert.equal(findPassage(wall, lane, speed), null);
      assert.equal(findPassage(trapped, lane, speed), null);
    }
  }
});
