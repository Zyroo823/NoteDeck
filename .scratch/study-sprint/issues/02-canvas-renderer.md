# Task 2 · Campus Line Canvas preview

Status: ready-for-human

Task 2 is ready for project owner review on `feat/study-sprint`. The [active spec](../spec.md) defines the stage. [Open the local preview](http://127.0.0.1:5177/dev/sprint.html).

## Try the preview

The opening still shows Library Walk. **Play preview** starts an automatic run at the beginning of the course. The line map seeks to a section. **Inspect** seeks to any obstacle, the gate frames or a runner pose. After seeking, Play continues from that point. The script finishes with a collision at 475 m.

From the repository root, this command starts the preview server.

```powershell
node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5177 --strictPort
```

## Files and decisions

- [Canvas renderer](../../../src/components/sprint/courseCanvas.ts) and [projection](../../../src/components/sprint/projection.ts) draw the three-lane track, rails, obstacle bodies and gate frames with flat fills. Projection uses F = 20. Canvas backing resolution is capped at twice the CSS size.
- [Section scenery](../../../src/components/sprint/campusBackdrop.ts) prepares one offscreen skyline and track bed for each section when the layout changes. [Student drawing](../../../src/components/sprint/student.ts) derives the backpack and pose from the live runner state.
- [Course window](../../../src/lib/sprint/run.ts) and [course spacing](../../../src/lib/sprint/course.ts) retain 16 m of passed geometry for the renderer. This keeps a gate crossbar or the tail of a train visible until it clears the camera. The cart’s raised cargo reaches 2.09 m, above the roughly 1.76 m jump apex. Changes to physics tuning in this stage total zero.
- [Preview page](../../../dev/sprint.html), [playback](../../../dev/sprint-preview.ts) and [styles](../../../dev/sprint-preview.css) are development files. The repo has no Storybook configuration. The preview replays seed 2000 with three scripted actions against the Task 1 rules. It requires neither sign-in nor set data.
- The production build contained zero Sprint preview files and zero checked Sprint markers in the application JavaScript. The production Sprint route and its chunk size belong to Task 3.

## Browser evidence

[Desktop Library Walk](../review-task-2/desktop-library.png) · [Desktop campus platform](../review-task-2/desktop-platform.png) · [Phone skybridge and gates](../review-task-2/phone-skybridge.png) · [Freight cart](../review-task-2/freight-cart.png) · [Five runner poses](../review-task-2/runner-poses.png)

The pose sheet uses cropped pixels from the five inspected browser frames. All other images are viewport screenshots. The 360 × 800 phone capture used device pixel ratio 3. The canvas measured 330 CSS pixels wide with a 660-pixel backing buffer, and the document fit the 360-pixel viewport.

The first Play began near 0 m. Blur paused playback, explicit resume completed the countdown, and the same detail could be selected again after playing. Every station and obstacle inspector responded. Idle, run, jump, slide and crash each selected the corresponding visible pose.

A browser pixel comparison verified the gate exit. With the runner 7 m beyond the gate, removing its frame changed 42,095 pixels on an 800 × 480 canvas. At 16.1 m beyond the gate, it changed zero pixels.

## Frame timing

Runtime instrumentation timed the existing renderer in Chromium 158.0.8127.38. Each row covers a complete replay through all three sections, four hazards, gate frames and the crash at 475 m. The measured interval is elapsed time between successive draws driven by requestAnimationFrame. Draw time is the synchronous Canvas call duration. Browser composition, GPU completion and physical display latency are outside the draw-time measurement.

| Viewport | CPU | Frames | Frame interval median / p95 / max, ms | Draw median / p95 / max, ms | Intervals over 33.3 ms* |
| --- | --- | ---: | --- | --- | ---: |
| 1280 × 820, DPR 1 | 1× | 2,838 | 10 / 10.9 / 271.9 | 0.5 / 1.3 / 6.8 | 1 |
| 1280 × 820, DPR 1 | 4× | 2,833 | 10 / 12.4 / 88.5 | 1.3 / 3.5 / 9.3 | 1 |
| 360 × 800, DPR 2 | 1× | 2,819 | 10 / 10.2 / 103.8 | 0.3 / 0.5 / 4 | 4 |
| 360 × 800, DPR 2 | 4× | 2,844 | 10 / 10.3 / 39.7 | 1.2 / 1.8 / 5.7 | 1 |

*Counted intervals above 33.34 ms. Each run measured roughly 28.5 seconds of simulated travel.

Apply these results to the measured Windows browser and emulated viewports. Physical mid-range phone performance remains unmeasured. The maximums include delays elsewhere in the browser or host. This measurement cannot isolate the cause of an individual long frame.

## Comments

- The Node suite passed all 83 tests. TypeScript passed via `npm run lint`. The production Vite build passed in a fresh temporary output folder. Vite reported the existing large application chunk, configuration-loader compatibility warning and the temporary external output path.
- An initial isolated-tab timing attempt timed out before the crash. The first phone capture also reported a desktop viewport, so it was discarded and recaptured in an explicitly sized mobile context. Only completed timing runs with verified dimensions are reported.
- Real swipe input, keyboard gameplay, the signed-in Games entry and study questions belong to later review stages. This stage verifies the renderer and scripted preview.
