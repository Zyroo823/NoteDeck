import { courseSpacing, createCourse, nextSection, type CourseCursor, type Gate, type GateReadingTime } from "./course";
import { advanceFrame, createRunner, laneAtDistance, obstacleEnd, physics, type FrameInput, type Lane, type Obstacle, type Runner } from "./physics";
import type { SprintSet } from "./eligibility";
import { createSprintQuestions, type SprintQuestion } from "./questions";

type RunGate = Gate & { readonly question?: SprintQuestion };

export interface SprintAnswer {
  readonly gateIndex: number;
  readonly question: SprintQuestion;
  readonly lane: Lane;
  readonly correct: boolean;
  readonly tick: number;
}

export interface SprintRun {
  readonly runner: Runner;
  readonly cursor: CourseCursor;
  readonly obstacles: readonly Obstacle[];
  readonly gates: readonly RunGate[];
  readonly answers: readonly SprintAnswer[];
  readonly correct: number;
  readonly readingTime?: GateReadingTime;
  readonly questionAt?: (index: number) => SprintQuestion;
}

// Refresh the bounded course window when the next section enters the horizon.
function fillCourse(run: SprintRun): SprintRun {
  const distance = run.runner.distance;
  const horizon = distance + courseSpacing.visibleDistance;
  let cursor = run.cursor;
  if (cursor.nextStart > horizon) return run;
  const behind = distance - courseSpacing.visibleBehind;
  const obstacles = run.obstacles.filter(o => obstacleEnd(o) >= behind);
  const gates = run.gates.filter(gate => gate.line >= behind);
  while (cursor.nextStart <= horizon) {
    const { section, next } = nextSection(cursor, run.readingTime);
    if (section.kind === "gate") gates.push(run.questionAt ? { ...section, question: run.questionAt(section.index) } : section);
    else obstacles.push(...section.obstacles);
    cursor = next;
  }
  return { ...run, cursor, obstacles, gates };
}

export function startSprint(seed: number, readingTime?: GateReadingTime, mode: CourseCursor["mode"] = "study",
    questionAt?: SprintRun["questionAt"]): SprintRun {
  return fillCourse({ runner: createRunner(), cursor: createCourse(seed, mode), obstacles: [], gates: [],
    answers: [], correct: 0, readingTime, questionAt });
}

export function startStudySprint(seed: number, deck: SprintSet): SprintRun {
  const questionAt = createSprintQuestions(deck, seed);
  return startSprint(seed, index => questionAt(index).readSeconds, "study", questionAt);
}

export function advanceSprint(run: SprintRun, elapsedMs: number, inputs?: readonly FrameInput[]): SprintRun {
  if (run.runner.crash) return run;
  const gate = run.gates.find(candidate => candidate.index === run.answers.length);
  const question = gate?.question;
  const maxTravel = physics.maxSpeed * physics.maxCatchUpSteps / physics.stepsPerSecond;
  let answer: SprintAnswer | undefined;
  // Install an observer only when this frame can reach the next gate.
  const observeStep = gate && question && gate.line - run.runner.distance <= maxTravel
    ? (before: Runner, after: Runner) => {
      if (before.distance >= gate.line || after.distance < gate.line) return;
      const lane = laneAtDistance(before, gate.line);
      answer = { gateIndex: gate.index, question, lane, correct: lane === question.correctLane, tick: after.tick };
    } : undefined;
  const runner = advanceFrame(run.runner, elapsedMs, run.obstacles, inputs, observeStep);
  if (runner === run.runner) return run;
  return fillCourse({ ...run, runner, answers: answer ? [...run.answers, answer] : run.answers,
    correct: run.correct + (answer?.correct ? 1 : 0) });
}
