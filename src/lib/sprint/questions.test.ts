import assert from "node:assert/strict";
import test from "node:test";
import { prepareSprintSet } from "./eligibility";
import { createSprintQuestions } from "./questions";
import { advanceSprint, startStudySprint } from "./run";

const sample = [
  { term: "Oak", definition: "A deciduous tree" },
  { term: "Pine", definition: "An evergreen conifer" },
  { term: "Cactus", definition: "A plant adapted to deserts" },
];

test("every gate gives two distinct distractors and never presents another valid answer", () => {
  const cards = [
    { term: "Oak", definition: "A deciduous tree" },
    { term: "Maple", definition: " A DECIDUOUS   TREE " },
    { term: "Pine", definition: "An evergreen conifer" },
    { term: "Cactus", definition: "A plant adapted to deserts" },
    { term: "pine", definition: "An evergreen conifer" },
  ];
  const deck = prepareSprintSet(cards);
  assert.equal(deck.answerSide, "term");
  assert.deepEqual(deck.eligibility, { playablePairs: 4, problem: null });
  const questionAt = createSprintQuestions(deck, 42);
  let appeared = false;
  for (let i = 0; i < 18; i++) {
    const question = questionAt(i);
    assert.equal(new Set(question.choices).size, 3);
    if (question.prompt !== "A deciduous tree") continue;
    appeared = true;
    assert.ok(["Oak", "Maple"].includes(question.choices[question.correctLane + 1]));
    assert.ok(question.choices.includes("Pine"));
    assert.ok(question.choices.includes("Cactus"));
  }
  assert.ok(appeared);
});

test("one direction is chosen for the whole set, with terms winning a tie", () => {
  const reversed = prepareSprintSet(sample.map(({ term, definition }) => ({ term: definition, definition: term })));
  const gate = createSprintQuestions(reversed, 27)(0);
  assert.equal(reversed.answerSide, "definition");
  assert.deepEqual([...gate.choices].sort(), ["Cactus", "Oak", "Pine"]);
  assert.equal(prepareSprintSet([{ term: "North", definition: "South" }]).answerSide, "term");
});

test("sets with fewer than three usable pairs or long text on both sides explain why", () => {
  assert.equal(prepareSprintSet(sample.slice(0, 2)).eligibility.problem, "too-few-pairs");
  assert.equal(prepareSprintSet(sample.map(card => ({ ...card, term: "tree" }))).eligibility.problem, "too-few-choices");
  const long = sample.map(card => ({ term: card.term.repeat(100), definition: card.definition.repeat(20) }));
  assert.equal(prepareSprintSet(long).eligibility.problem, "long-text");
});

test("a run keeps its original snapshot and covers every prompt before reshuffling", () => {
  const cards = sample.map(card => ({ ...card }));
  const deck = prepareSprintSet(cards);
  cards[0].definition = "A changed description";
  cards.splice(1);
  for (const seed of [0, 1, 42, 0xffffffff]) {
    const pick = createSprintQuestions(deck, seed);
    const sequence = Array.from({ length: 24 }, (_, i) => pick(i).prompt);
    for (let i = 0; i < sequence.length; i += 3) {
      assert.deepEqual([...sequence.slice(i, i + 3)].sort(), sample.map(card => card.definition).sort());
      if (i) assert.notEqual(sequence[i], sequence[i - 1]);
    }
    const replay = createSprintQuestions(deck, seed);
    const lanes = new Set<number>();
    for (let i = 23; i >= 0; i--) {
      assert.deepEqual(pick(i), replay(i));
      lanes.add(pick(i).correctLane);
    }
    assert.equal(lanes.size, 3);
  }
});

test("two playable prompts alternate when a third prompt cannot offer two distractors", () => {
  const deck = prepareSprintSet([
    { term: "A", definition: "First concept" },
    { term: "B", definition: "First concept" },
    { term: "D", definition: "Second concept" },
    { term: "A", definition: "Optional concept with many valid answers" },
    { term: "B", definition: "Optional concept with many valid answers" },
    { term: "C", definition: "Optional concept with many valid answers" },
  ]);
  assert.deepEqual(deck.eligibility, { playablePairs: 3, problem: null });
  const pick = createSprintQuestions(deck, 1);
  assert.notEqual(pick(0).prompt, pick(1).prompt);
  for (let i = 2; i < 8; i++) assert.equal(pick(i).prompt, pick(i - 2).prompt);
});

test("multiple valid synonyms for a single playable prompt cannot repeat at every gate", () => {
  const deck = prepareSprintSet([
    ...["A", "B", "C"].map(term => ({ term, definition: "First description" })),
    ...["A", "B", "C", "D", "E"].map(term => ({ term, definition: "Catch-all description" })),
  ]);
  assert.deepEqual(deck.eligibility, { playablePairs: 3, problem: "single-prompt" });
});

test("short gates allow six seconds and long prompts reserve extra clear track", () => {
  const short = startStudySprint(42, prepareSprintSet(sample));
  const long = startStudySprint(42, prepareSprintSet(sample.map(card => ({
    ...card, definition: card.definition.repeat(12),
  }))));
  const a = short.gates[0], b = long.gates[0];
  assert.equal(a.question?.readSeconds, 6);
  assert.ok(b.question!.readSeconds > 6);
  assert.ok(b.line - b.approachStart > a.line - a.approachStart);
});

test("the occupied lane at the crossing scores once, independent of frame length", () => {
  const start = startStudySprint(42, prepareSprintSet(sample));
  const gate = start.gates[0];
  const before = { ...start, runner: { ...start.runner, distance: gate.line - 0.005, x: 0.48, lane: 1 as const } };
  const batched = advanceSprint(before, 100);
  let split = before as typeof start;
  for (let frame = 0; frame < 12; frame++) split = advanceSprint(split, 100 / 12);
  assert.deepEqual(batched.answers, split.answers);
  assert.equal(batched.answers.length, 1);
  assert.equal(batched.answers[0].lane, 0);
  assert.ok(batched.runner.x > 0.5);
  assert.equal(advanceSprint(batched, 100).answers.length, 1);

  const match = gate.question!.correctLane;
  const correct = advanceSprint({ ...before, runner: { ...before.runner, x: match, lane: match } }, 100);
  assert.equal(correct.correct, 1);
  assert.equal(advanceSprint(correct, 100).correct, 1);
});
