import { obstacleEnd, physics, speedAt, type Obstacle, type ObstacleKind } from "./physics";

export const lanes = [-1, 0, 1] as const;
export const courseSpacing = {
  firstObstacle: 42,
  betweenChunks: 22,
  beforeGateApproach: 32,
  afterGate: 29,
  readSeconds: 6,
  visibleDistance: 130,
  visibleBehind: 16,
} as const;

interface ObstacleRow {
  readonly offset: number;
  readonly lanes: readonly [ObstacleKind | null, ObstacleKind | null, ObstacleKind | null];
}

export interface ObstacleChunk {
  readonly id: string;
  readonly rows: readonly ObstacleRow[];
}

const introductions: readonly ObstacleChunk[] = [
  { id: "library-hurdle", rows: [{ offset: 0, lanes: [null, "hurdle", null] }] },
  { id: "platform-gantry", rows: [{ offset: 0, lanes: [null, "gantry", null] }] },
  { id: "parked-shuttle", rows: [{ offset: 0, lanes: ["shuttle", null, null] }] },
  { id: "freight-cart", rows: [{ offset: 0, lanes: [null, null, "cart"] }] },
];

const mixedChunks: readonly ObstacleChunk[] = [
  { id: "library-siding", rows: [{ offset: 0, lanes: ["shuttle", "hurdle", null] }] },
  { id: "hurdle-crossing", rows: [{ offset: 0, lanes: ["cart", "hurdle", "shuttle"] }] },
  { id: "platform-underpass", rows: [{ offset: 0, lanes: ["shuttle", "gantry", "cart"] }] },
  { id: "platform-weave", rows: [
    { offset: 0, lanes: ["shuttle", "cart", null] },
    { offset: 30, lanes: [null, "shuttle", "cart"] },
  ] },
  { id: "maintenance-works", rows: [
    { offset: 0, lanes: [null, "gantry", "shuttle"] },
    { offset: 25, lanes: ["cart", "hurdle", "shuttle"] },
  ] },
];

export const obstacleChunks: readonly ObstacleChunk[] = [...introductions, ...mixedChunks];

export function placeChunk(chunk: ObstacleChunk, start: number): Obstacle[] {
  const obstacles: Obstacle[] = [];
  for (const row of chunk.rows) {
    for (const lane of lanes) {
      const kind = row.lanes[lane + 1];
      if (kind) obstacles.push({ kind, lane, start: start + row.offset });
    }
  }
  return obstacles;
}

export interface Gate {
  readonly kind: "gate";
  readonly index: number;
  readonly approachStart: number;
  readonly line: number;
}

export type CourseSection = Gate | {
  readonly kind: "obstacles";
  readonly chunkId: string;
  readonly obstacles: readonly Obstacle[];
};

export interface CourseCursor {
  readonly mode: "study" | "obstacles";
  readonly sectionIndex: number;
  readonly nextStart: number;
  readonly randomState: number;
}

export function createCourse(seed: number, mode: CourseCursor["mode"] = "study"): CourseCursor {
  return { mode, sectionIndex: 0, nextStart: courseSpacing.firstObstacle, randomState: seed >>> 0 };
}

// A 32-bit LCG. Use the high bits to select a pattern, including when the seed is zero.
export function nextRandom(state: number): number {
  return (Math.imul(state, 1664525) + 1013904223) >>> 0;
}

// A snapshot-backed provider must return the same duration for the same gate index.
export type GateReadingTime = (gateIndex: number) => number;

export function nextSection(cursor: CourseCursor, readingTime?: GateReadingTime):
    { section: CourseSection; next: CourseCursor } {
  const cycle = Math.floor(cursor.sectionIndex / 3);
  const slot = cursor.sectionIndex % 3;
  const sectionIndex = cursor.sectionIndex + 1;
  if (cursor.mode === "study" && slot === 2) {
    const requested = readingTime?.(cycle) ?? courseSpacing.readSeconds;
    const seconds = Number.isFinite(requested) ? Math.max(courseSpacing.readSeconds, requested) : courseSpacing.readSeconds;
    // Even while accelerating, speed cannot exceed this bound before the reading window ends.
    const maxReadingSpeed = speedAt(cursor.nextStart + physics.maxSpeed * seconds);
    const line = cursor.nextStart + maxReadingSpeed * seconds;
    return {
      section: { kind: "gate", index: cycle, approachStart: cursor.nextStart, line },
      next: { ...cursor, sectionIndex, nextStart: line + courseSpacing.afterGate },
    };
  }

  const chunkIndex = cursor.mode === "obstacles" ? cursor.sectionIndex : cycle * 2 + slot;
  let randomState = cursor.randomState;
  let chunk = introductions[chunkIndex];
  if (!chunk) {
    randomState = nextRandom(randomState);
    chunk = mixedChunks[Math.floor(randomState / 0x100000000 * mixedChunks.length)];
  }
  const obstacles = placeChunk(chunk, cursor.nextStart);
  const tail = obstacles.reduce((end, obstacle) => Math.max(end, obstacleEnd(obstacle)), cursor.nextStart);
  const gap = cursor.mode === "study" && slot === 1 ? courseSpacing.beforeGateApproach : courseSpacing.betweenChunks;
  return {
    section: { kind: "obstacles", chunkId: chunk.id, obstacles },
    next: { ...cursor, sectionIndex, nextStart: tail + gap, randomState },
  };
}
