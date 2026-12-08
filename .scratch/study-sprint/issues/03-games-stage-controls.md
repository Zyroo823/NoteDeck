# Task 3 · Games, full-screen stage and controls

Status: ready-for-human

[Campus Line spec](../spec.md) · [Games](../review-task-3/games.png) · [Picker](../review-task-3/picker.png) · [Ready](../review-task-3/ready.png) · [Phone ready](../review-task-3/phone-ready.png) · [Phone run](../review-task-3/phone-run.png) · [Pause](../review-task-3/paused.png) · [Crash](../review-task-3/crash.png)

## Try it

Run `npm run dev`, sign in, open **Games → Study Sprint → Choose a set** and select a set with three distinct complete pairs. Use **Start run**. The course opens with a center-lane hurdle at 42 m. Try steering past it, pausing and resuming, then using Back during play. Enable tap controls on the ready screen to try them. The current stage is local obstacle play. The HUD shows zero correct. Questions and rewards have later review stops.

## Changes

| Files | What changed |
| --- | --- |
| `src/App.tsx`, `server.ts`, `src/types/api.ts` | Lazy Games and Sprint routes, server page recognition, owned library pair count, router support for confirming a history traversal during a run. |
| `src/components/GamesView.tsx`, `src/lib/sprint/eligibility.ts` | Games entry beside the existing Match picker, set counts and eligibility, empty-library and retry states. |
| `src/components/sprint/{SprintStage,SprintCourse}.tsx`, `sprint.css` | Ready, countdown, course, HUD, pause, exit/restart confirmation and crash screens. New runs recheck the selected set. Pointer and keyboard input feed the fixed-step simulation. |
| `src/lib/sprint/{course,run}.ts`, `src/components/sprint/campusBackdrop.ts` | Obstacle-only course mode with the same authored patterns and 22 m recovery gap. Rotate scenery by distance. |
| `src/lib/sprint/{course,eligibility}.test.ts` | Cover complete distinct pairs, all introductions, recovery spacing and absence of study gates in obstacle mode. |
| `public/campus-line.webp`, [asset record](../assets.md) | 15,664-byte still captured from the Task 2 Canvas renderer. |

## Verification

Signed-in Chrome testing used the real local Express API, two account identities and temporary storage. Desktop checks covered the picker, small sets, start and resume countdowns, arrows and WASD, held-key repeat suppression, fast-fall, pause, restart, hurdle collision, replay, both outcomes of exit confirmation, and in-app browser Back. The reduced-motion setting reached the renderer. A simulated blur left the run paused until explicit resume. A forced failed HTTP request recovered on retry. A real set edit required review before Start. Deleted sets, other users’ sets and expired sessions displayed recovery actions.

In a 360 × 800 touch viewport, the browser dispatched touch gestures for all four actions. The harness observed actual runner state after each gesture. A short drag was ignored, a long reversing swipe produced one action, the default course had no tap buttons, and opt-in jump and lane buttons responded. The full desktop and phone pass reported zero page JavaScript errors.

`npm run lint` and all 85 Node tests passed. `npm run build` succeeded with a temporary output directory. Vite reported its configuration-loader compatibility notice, the external output path and the existing main bundle size warning. The stage JavaScript was 25.53 kB (9.66 kB gzip), its CSS 4.52 kB (1.52 kB gzip), and the shared eligibility module 0.21 kB (0.16 kB gzip). A browser check of the built assets observed the Sprint stage chunk first loading on entry to the stage.

With the built client, a 360 × 800 Chrome viewport at DPR 2 recorded 115 frame intervals per setting during obstacle play. Median and 95th percentile were 10.0 and 10.2 ms at normal CPU, and 10.0 and 10.1 ms at 4× CPU throttle. These are short presentation-interval samples. The ready screen fit widths of 320 and 768 px and an 800 × 360 landscape viewport.

## Comments

- Switching between two Chrome tabs with focus emulation disabled fired blur and focus. Returning to the course showed the pause menu until Resume. A separate headless DevTools freeze/thaw probe timed out waiting for that menu. This browser reported visible on tab blur, so a mobile OS suspend and a visibility-only background transition remain unverified.

- Browser testing exposed a Back traversal that dismissed the stage before confirmation and a missed Pause click immediately after a mobile swipe. The app router now checks the active run before changing views. The course buttons respond to primary pointer release and retain keyboard activation. Both scenarios passed the rerun.
- The first preview screenshot had a missing image because the temporary Vite server had indexed its public files before the image was created. Restarting it served the WebP. The retained captures include the rendered course.
- An initial spacing test subtracted floating-point positions and got 21.999999999999986 m. Comparing the next position with the previous obstacle end plus 22 m passed. Gameplay tuning stayed at the specified values.
- Verification used emulated touch and desktop Chrome. A physical phone, real safe-area cutouts, spoken screen-reader output and deployed hosting remain unverified. Task 4 awaits review.
