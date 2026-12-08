# Task 6 · Campus Line visual polish

Status: ready-for-human

[Library Walk](../review-task-6/library.png) · [Campus platform](../review-task-6/platform.png) · [Open skybridge](../review-task-6/bridge.png) · [Jump](../review-task-6/jump.png) · [Slide](../review-task-6/slide.png) · [Phone run](../review-task-6/live-phone.png) · [Phone question](../review-task-6/question-phone.png)

## Implementation

The supplied storyboard guided the dusk colors, glass library, illuminated clock tower, station arcade, campus banners and suspended bridge. The ivory shuttle has a curved nose, destination sign, paired lamps, teal livery and passenger windows. The student wears a track jacket and a teal book-emblem backpack. The artwork uses the existing Canvas 2D renderer and projection. Static backdrops and the shuttle face are cached, and the runner reuses its vector paths across poses. The JS art loads with Sprint. [Asset sources and cover encoding](../assets.md)

## Verification

- In local Chrome the development preview played the course and rendered all three sections, the four obstacle types, gates and all five runner poses at desktop and phone viewport sizes. A signed-in run at 360 × 800 reached a question with three visible answer choices. Both browser passes completed without page JavaScript errors. Games and the ready screen decoded the new 768 × 432 WebP.
- Over 145 sampled preview frames after warm-up, desktop at 1280 × 800 and DPR 1 had a 10.0 ms median / 10.2 ms p95 interval between draws and 0.3 / 0.4 ms Canvas draw time. At 360 × 800, DPR 2 and 4× DevTools CPU throttling, those results were 10.0 / 10.4 ms and 1.1 / 1.5 ms. Draw time measures the synchronous Canvas calls, excluding GPU presentation. These are headless Chrome measurements on this computer. Physical phone GPU and touch latency were not measured.
- TypeScript, the production build to a temporary directory and all 99 Node tests passed. The lazy Sprint stage is 39.68 kB raw / 15.23 kB gzip for JavaScript and 6.70 / 2.00 kB for CSS. The existing Vite configuration and main-chunk size notices remain. The local app on port 3000 served the updated artwork.

## Comments

The first desktop capture showed an empty area under the station canopy. The final pass added the recessed arcade and campus hall. Screenshot capture used an isolated local account and store. The sandbox initially denied creating the screenshot directory. The scoped copy succeeded. This stage changed artwork and cover loading, with no gameplay tuning changes. Task 7 awaits owner review.
