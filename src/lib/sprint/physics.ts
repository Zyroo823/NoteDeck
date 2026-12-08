export type Lane = -1 | 0 | 1;
export type SprintAction = "left" | "right" | "jump" | "slide";
export interface FrameInput {
  readonly offsetMs: number; // Time since the beginning of this frame.
  readonly action: SprintAction;
}

const noActions: readonly SprintAction[] = [];
const noInputs: readonly FrameInput[] = [];

export const physics = {
  stepsPerSecond: 120,
  maxCatchUpSteps: 12,
  startSpeed: 14,
  maxSpeed: 24,
  speedGainPerMeter: 0.012,
  jumpVelocity: 9.2,
  gravity: 24,
  slideSeconds: 0.6,
  laneRate: 14,
  contactDepth: 0.4,
  contactWidth: 0.52,
} as const;

export const geometry = {
  shuttle: { length: 11 },
  cart: { length: 2.4 },
  hurdle: { length: 0.8, height: 0.55 },
  gantry: { length: 3, beamBottom: 1.2, beamTop: 1.65 },
} as const;

export type ObstacleKind = keyof typeof geometry;
export interface Obstacle {
  readonly kind: ObstacleKind;
  readonly lane: Lane;
  readonly start: number; // Near end, in metres from the start of the run.
}

export function obstacleEnd(obstacle: Obstacle): number {
  return obstacle.start + geometry[obstacle.kind].length;
}

export interface Runner {
  readonly distance: number;
  readonly lane: Lane; // Target lane. The body occupies x throughout a lane change.
  readonly x: number;
  readonly height: number;
  readonly verticalVelocity: number;
  readonly slideRemaining: number;
  readonly slideOnLanding: boolean;
  readonly crash: ObstacleKind | null;
  readonly tick: number;
  readonly fractionalTick: number;
  readonly pendingActions: readonly SprintAction[];
}

export function createRunner(lane: Lane = 0): Runner {
  return { distance: 0, lane, x: lane, height: 0, verticalVelocity: 0,
    slideRemaining: 0, slideOnLanding: false, crash: null, tick: 0, fractionalTick: 0, pendingActions: noActions };
}

export function speedAt(distance: number): number {
  return Math.min(physics.maxSpeed, physics.startSpeed + distance * physics.speedGainPerMeter);
}

export function applyAction(runner: Runner, action: SprintAction): Runner {
  if (runner.crash) return runner;
  if (action === "left" || action === "right") {
    const lane = Math.max(-1, Math.min(1, runner.lane + (action === "left" ? -1 : 1))) as Lane;
    return lane === runner.lane ? runner : { ...runner, lane };
  }
  const airborne = runner.height > 0 || runner.verticalVelocity !== 0 || runner.slideOnLanding;
  if (action === "jump") {
    if (airborne || runner.slideRemaining > 0) return runner;
    return { ...runner, verticalVelocity: physics.jumpVelocity };
  }
  if (airborne) {
    return { ...runner, verticalVelocity: Math.min(runner.verticalVelocity, -physics.jumpVelocity), slideOnLanding: true };
  }
  return runner.slideRemaining > 0 ? runner : { ...runner, slideRemaining: physics.slideSeconds };
}

const stepSeconds = 1 / physics.stepsPerSecond;
const laneDecay = Math.exp(-physics.laneRate * stepSeconds);

function xAt(runner: Runner, seconds: number): number {
  const decay = seconds === stepSeconds ? laneDecay : Math.exp(-physics.laneRate * seconds);
  return runner.lane + (runner.x - runner.lane) * decay;
}

export function laneAtDistance(runner: Runner, distance: number): Lane {
  const x = xAt(runner, (distance - runner.distance) / speedAt(runner.distance));
  return Math.floor(x + 0.5) as Lane;
}

function timeAtX(runner: Runner, x: number): number {
  return -Math.log((x - runner.lane) / (runner.x - runner.lane)) / physics.laneRate;
}

function heightAt(runner: Runner, seconds: number): number {
  return Math.max(0, runner.height + seconds * (runner.verticalVelocity - physics.gravity * seconds / 2));
}

function timeDescendingTo(runner: Runner, height: number): number {
  const v = runner.verticalVelocity;
  return (v + Math.sqrt(v * v + 2 * physics.gravity * (runner.height - height))) / physics.gravity;
}

// Intersect depth and lateral contact in time. A pose is dangerous only while both overlap.
function firstContact(runner: Runner, obstacle: Obstacle, speed: number, endX: number): number {
  let enter = Math.max(0, (obstacle.start - physics.contactDepth - runner.distance) / speed);
  let leave = Math.min(stepSeconds, (obstacleEnd(obstacle) + physics.contactDepth - runner.distance) / speed);
  if (enter > leave) return Infinity;

  const left = obstacle.lane - physics.contactWidth;
  const right = obstacle.lane + physics.contactWidth;
  if (Math.max(runner.x, endX) < left || Math.min(runner.x, endX) > right) return Infinity;
  if (runner.x < left) enter = Math.max(enter, timeAtX(runner, left));
  if (runner.x > right) enter = Math.max(enter, timeAtX(runner, right));
  if (endX < left) leave = Math.min(leave, timeAtX(runner, left));
  if (endX > right) leave = Math.min(leave, timeAtX(runner, right));
  if (enter > leave) return Infinity;

  if (obstacle.kind === "hurdle") {
    const bar = geometry.hurdle.height;
    if (heightAt(runner, enter) <= bar) return enter;
    if (heightAt(runner, leave) <= bar) return timeDescendingTo(runner, bar);
    return Infinity;
  }
  if (obstacle.kind === "gantry") {
    if (runner.slideOnLanding && timeDescendingTo(runner, 0) <= enter) return Infinity;
    return runner.slideRemaining <= leave ? Math.max(enter, runner.slideRemaining) : Infinity;
  }
  return enter;
}

export function stepRunner(runner: Runner, obstacles: readonly Obstacle[], speed = speedAt(runner.distance)): Runner {
  if (runner.crash) return runner;
  const endX = xAt(runner, stepSeconds);
  let contact = Infinity;
  let crash: ObstacleKind | null = null;
  for (const obstacle of obstacles) {
    const time = firstContact(runner, obstacle, speed, endX);
    if (time < contact) {
      contact = time;
      crash = obstacle.kind;
    }
  }
  const seconds = Math.min(contact, stepSeconds);
  const height = heightAt(runner, seconds);
  const landingSlide = runner.slideOnLanding && height === 0;
  const slideRemaining = landingSlide
    ? physics.slideSeconds - (seconds - timeDescendingTo(runner, 0))
    : Math.max(0, runner.slideRemaining - seconds);
  return { ...runner, distance: runner.distance + speed * seconds, tick: runner.tick + 1,
    x: crash ? xAt(runner, seconds) : endX, height, verticalVelocity: height > 0 ? runner.verticalVelocity - physics.gravity * seconds : 0,
    slideRemaining, slideOnLanding: runner.slideOnLanding && !landingSlide, crash };
}

type ObserveStep = (before: Runner, after: Runner) => void;

function advanceInterval(runner: Runner, elapsedMs: number, obstacles: readonly Obstacle[], observeStep?: ObserveStep): Runner {
  if (!elapsedMs || runner.crash) return runner;
  const total = runner.fractionalTick + elapsedMs * physics.stepsPerSecond / 1000;
  const steps = Math.floor(total + 1e-10);
  for (let i = 0; i < steps && !runner.crash; i++) {
    const before = runner;
    runner = stepRunner(runner, obstacles);
    observeStep?.(before, runner);
    if (runner.pendingActions.length) {
      for (const action of runner.pendingActions) runner = applyAction(runner, action);
      runner = { ...runner, pendingActions: noActions };
    }
  }
  const remainder = total - steps;
  return { ...runner, fractionalTick: runner.crash || remainder < 1e-10 ? 0 : remainder };
}

// Inputs arrive in time order. A mid-tick gesture takes effect at the following boundary.
export function advanceFrame(runner: Runner, elapsedMs: number, obstacles: readonly Obstacle[], inputs = noInputs,
    observeStep?: ObserveStep): Runner {
  if (runner.crash || !Number.isFinite(elapsedMs) || elapsedMs < 0) return runner;
  const budgetMs = Math.min(elapsedMs, physics.maxCatchUpSteps * 1000 / physics.stepsPerSecond);
  let previousMs = 0;
  for (const input of inputs) {
    if (!Number.isFinite(input.offsetMs)) continue;
    const at = Math.max(previousMs, Math.min(budgetMs, input.offsetMs));
    runner = advanceInterval(runner, at - previousMs, obstacles, observeStep);
    if (runner.crash) return runner;
    runner = runner.fractionalTick === 0
      ? applyAction(runner, input.action)
      : { ...runner, pendingActions: [...runner.pendingActions, input.action] };
    previousMs = at;
  }
  return advanceInterval(runner, budgetMs - previousMs, obstacles, observeStep);
}
