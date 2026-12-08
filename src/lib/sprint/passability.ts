import { courseSpacing, lanes, placeChunk, type ObstacleChunk } from "./course";
import { applyAction, createRunner, geometry, obstacleEnd, physics, stepRunner, type Lane, type Runner, type SprintAction } from "./physics";

export interface PassageInput {
  readonly tick: number;
  readonly action: SprintAction;
}

// Offline, constructive check. A returned input list is a witness that can be replayed independently.
export function findPassage(chunk: ObstacleChunk, startingLane: Lane, speed: number): PassageInput[] | null {
  if (!Number.isFinite(speed) || speed < physics.startSpeed || speed > physics.maxSpeed) {
    throw new RangeError("Passage speed must be within the playable range.");
  }
  const halfGap = courseSpacing.betweenChunks / 2;
  const obstacles = placeChunk(chunk, halfGap);
  const finish = Math.max(0, ...obstacles.map(obstacleEnd)) + halfGap;

  function tryRow(index: number, start: Runner, firstInputTick: number): PassageInput[] | null {
    if (index === chunk.rows.length) {
      let runner = start;
      while (!runner.crash && runner.distance < finish) runner = stepRunner(runner, obstacles, speed);
      return !runner.crash && runner.height === 0 && runner.slideRemaining === 0
        && Math.abs(runner.x - runner.lane) < 0.01 ? [] : null;
    }
    const row = chunk.rows[index];
    const front = halfGap + row.offset;
    for (const lane of lanes) {
      const hazard = row.lanes[lane + 1];
      if (hazard === "cart" || hazard === "shuttle") continue;
      let poseAction: SprintAction | null = hazard === "hurdle" ? "jump" : hazard === "gantry" ? "slide" : null;
      const actionDistance = front - speed * (hazard === "hurdle" ? 0.30 : 0.18);
      const steerDistance = front - speed * 0.40;
      const clearDistance = front + (hazard ? geometry[hazard].length : 0) + physics.contactDepth;
      let runner = start;
      let nextInputTick = firstInputTick;
      const inputs: PassageInput[] = [];
      while (!runner.crash && runner.distance <= clearDistance) {
        if (runner.tick >= nextInputTick) {
          let action: SprintAction | null = null;
          if (runner.lane !== lane && runner.distance >= steerDistance) action = runner.lane < lane ? "right" : "left";
          else if (runner.distance >= actionDistance) {
            action = poseAction;
            poseAction = null;
          }
          if (action) {
            inputs.push({ tick: runner.tick, action });
            runner = applyAction(runner, action);
            nextInputTick = runner.tick + Math.round(0.15 * physics.stepsPerSecond);
          }
        }
        runner = stepRunner(runner, obstacles, speed);
      }
      if (!runner.crash) {
        const rest = tryRow(index + 1, runner, nextInputTick);
        if (rest) return inputs.concat(rest);
      }
    }
    return null;
  }

  return tryRow(0, createRunner(startingLane), 0);
}
