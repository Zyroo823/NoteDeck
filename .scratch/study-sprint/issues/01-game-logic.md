# Task 1 · Campus Line game logic

Status: ready-for-human

Implementation complete on `feat/study-sprint` for project owner review. [Active spec](../spec.md) · [Prior spec and discovery](../prior-spec-2026-11-30.md)

## Files and entry points

- [Physics](../../../src/lib/sprint/physics.ts) advances the runner at 120 Hz and finds first contact using the overlap in time of the body and hazard. Frame inputs are timestamped, including gestures received during a stall.
- [Course](../../../src/lib/sprint/course.ts) streams four single-hazard lessons followed by seeded choices from five mixed chunks. Gate positions reserve reading time and recovery.
- [Run](../../../src/lib/sprint/run.ts) exposes `startSprint(seed, readingTime?)` and `advanceSprint(run, elapsedMs, inputs?)`. Each frame input supplies `{ offsetMs, action }`. The course window is bounded and the validator is separate from the play path.
- [Passability](../../../src/lib/sprint/passability.ts) searches for an input sequence and simulates the complete passage with the live physics. Inputs in a witness are at least 150 ms apart. Each proof starts 11 m before the first front and ends grounded, standing and within 0.01 lane of center in the next recovery gap. A witness proves that a path exists. An unsuccessful search does not exhaust every physically possible human input.
- [Physics tests](../../../src/lib/sprint/physics.test.ts) and [course tests](../../../src/lib/sprint/course.test.ts) use the existing Node test runner. New app dependencies, UI and server changes total zero.

## How to try it

From the repository root, run the Sprint tests in PowerShell.

```powershell
node --import tsx --test src/lib/sprint/*.test.ts
```

To inspect a real run, the following command advances seed 37 in 100 ms frames with no input. The runner hits the first hurdle at 41.6 m.

```powershell
node --import tsx --input-type=module -e "import { startSprint, advanceSprint } from './src/lib/sprint/run.ts'; let r = startSprint(37); while (!r.runner.crash) r = advanceSprint(r, 100); console.log(r.runner.distance, r.runner.crash)"
```

## Verification · 2026-11-30

| Check | Observed |
| --- | --- |
| Sprint Node tests | 23 passed. Every one of the 54 chunk, lane and speed-limit combinations produced an input list that a second simulation replayed. A three-lane wall and overlapping forced jump and slide patterns failed validation as expected. |
| Full regression suite | 83 passed, zero failures or skips. Used Node with `--import tsx --test` and all 16 test files under `src` and `server`. |
| TypeScript and production build | `npm run lint` passed. `npm run build -- --outDir <fresh temporary directory>` passed. Vite warned about the existing config’s use of `__dirname`, the external output directory, and the existing main JS chunk above 500 kB. The app has no Sprint route in Task 1. |
| Chromium rules check | Ran the source bundled in memory on a blank, isolated Chromium tab. Thirteen hazard and movement cases passed. Independently replayed 297 passages across nine chunks, three starting lanes and every whole-number speed from 14 through 24 m/s. |
| Continuous course in Chromium | Three seeds each completed 80 obstacle chunks and passed 40 reserved gate positions with the live speed ramp. Distances rounded to 10,363 m, 10,440 m and 10,638 m. Each reached 24 m/s. Replaying seed 37 reproduced its result. |
| Timing in Chromium | Identical timed inputs produced the same state at 30, 60 and 144 Hz. Starting at 40.65 m, an immediate left action cleared a hurdle. A left action 80 ms into the same 100 ms frame hit the hurdle at 41.6 m before the input took effect. The integrated first gate also accepted a ten-second reading window. |

## Initial values requiring playtest

The approved speed, jump, slide, lane easing and overlap values were used as supplied. Task 1 selected a 12-step catch-up ceiling, a 42 m opening, two chunks per gate, a 0.8 m hurdle depth and a 3 m gantry depth. Fast-fall starts at a downward speed of at least 9.2 m/s. Gate recovery is 29 m. The 32 m lead-in ends at the start of the separate reading interval. These are initial settings. Human reaction time, swipe feel, actual reading time, rendered frame time and physical phone performance await the relevant review stages.

## Comments

- The starting tree contained 27 modified tracked files and 297 untracked files. The original Sprint spec was preserved byte for byte before editing.
- Reviewed the repo skill catalog and applied the Task 1 engineering, test, specification and code-review workflows, including Ponytail. The visual, publishing and setup workflows have no deliverable at this stop.
- Intermediate test-first runs failed while the new modules and reviewed behaviors were missing. Review caught the late-input ordering, the first gate’s fixed reading time, and a false rejection when a neighboring train outlasted a cart. Those cases pass after the fixes. The sequencer also advances safely if a future authored chunk contains no hazards.
- The sandbox initially denied writes in the local tracker folder. Scoped approval allowed the requested documents to be written there. Task 1 has no visual surface to capture. The browser runs above exercised the simulation with scripted inputs.
