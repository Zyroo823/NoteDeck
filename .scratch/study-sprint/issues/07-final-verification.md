# Task 7 · Campus Line final verification

Status: ready-for-human

The final pass used local Chrome, disposable accounts and isolated JSON stores. Controls and collision checks observed the runner through the development renderer. Performance, network recovery, layout and the other NoteDeck activities used the production build with the real local Express API.

## Gameplay and accessibility

| Check | Result |
| --- | --- |
| Desktop controls | A/D, Left/Right, W/Up, S/Down and Escape worked. A repeated keydown produced one lane change. The browser observed the jump, fast-fall, landing slide and paused distance. |
| Touch controls | Chrome dispatched touch swipes in all four directions at 360 × 800. A short drag was ignored and a reversing swipe fired once. Tap controls were off by default and responded when enabled. |
| Pause and menus | Start counted 3, 2, 1. Switching tabs paused play, returning kept the menu open and Resume used the shorter countdown. Keyboard activation covered ready, pause, cancel exit, resume and replay. Browser Back prompted during play. |
| Hazards | In four separate signed-in runs, the real stage reported the hurdle, overhead gantry, shuttle train and freight cart as the respective crash reason. The longer runs jumped the opening hurdle and slid under the gantry before reaching the vehicles. These probes used a controlled browser clock. |
| Study gates and replay | The desktop run missed one gate, answered the next correctly and finished at 1 / 2 with one missed answer. The current round kept its card snapshot through a set edit and replay picked up the edit. At 320 px a long question scrolled and a swipe selected the correct answer. |
| Reduced motion and announcements | Reduced-motion preference reached the live renderer. Chrome exposed both gate outcomes as polite status messages in its accessibility tree, including the correction for a wrong answer. Distance stayed outside live regions. Actual speech and mobile OS suspension require device testing. |
| Wallet retry | On the built client the server saved a 3-point credit before the harness dropped the response. After a failed automatic retry, manual retry returned the same receipt. Three finish submissions produced one wallet entry. |
| Reconnection | In a separate real-time run Chrome went offline after a correct gate and before the crash. Results showed the retry state. Switching Chrome back online automatically recovered the receipt and the wallet contained exactly one 3-point credit. |

## Layout and performance

At 320 × 740 and 360 × 800, the first cutout check found the question panel 14 px inside a simulated 44 px left inset. The question and feedback positioning in `src/components/sprint/sprint.css` now uses both safe-area edges and automatic horizontal margins. The rebuilt app cleared the cutout on both sides. All five layouts fit horizontally, showed the three answer labels and had no chatbot launcher on the course. The actual tab-switch probe saw browser blur and focus while the document remained visible.

| Production build, 360 × 800 at DPR 2 | Frame intervals sampled | Median | p95 | Longest | Longest near first question |
| --- | ---: | ---: | ---: | ---: | ---: |
| Normal CPU | 671 | 10.0 ms | 10.1 ms | 10.2 ms | 10.1 ms |
| DevTools 4× CPU throttle | 647 | 10.0 ms | 10.1 ms | 10.2 ms | 10.1 ms |

These are animation-frame intervals measured from early obstacle play through the first question. The first-question window covers ten intervals around the panel appearing. Games skipped the Sprint stage asset and entering Sprint fetched it. The stage JavaScript is 39.68 kB raw / 15.23 kB gzip and its CSS is 6.73 kB raw / 2.01 kB gzip. Chrome emulation cannot measure a physical phone's GPU or touch latency. ADB listed no connected devices.

[320 px](../review-task-7/question-320.png) · [360 px](../review-task-7/question-360.png) · [768 px](../review-task-7/question-768.png) · [1280 px](../review-task-7/question-1280.png) · [800 × 360 landscape](../review-task-7/question-800.png) · [Long prompt](../review-task-7/phone-long-question.png) · [Missed answer](../review-task-7/desktop-results.png) · [Retry](../review-task-7/retry.png) · [Wallet receipt](../review-task-7/wallet-receipt.png)

## NoteDeck regressions

The assistant launcher opened and closed its dialog on Games. Match completed six pairs and credited 130 points. Test displayed both saved fixture questions together and Mock Test displayed one at a time. Both server-graded submissions scored 2 / 2. The shared allowance brought the balance to 200. Buying the Moonrise cover for 30 and equipping it persisted after reload, with 170 remaining. The checks used saved assessment questions and did not call an external AI provider.

`npm run lint`, `npm run build -- --outDir <temporary directory>`, and all 99 Node tests passed after the CSS fix. Vite reported its existing configuration compatibility and main bundle size notices. Verification used local hosting and did not exercise production PostgreSQL.

## Tuning

No supplied starting value changed. The projection uses F = 20 and 130 m visibility. Speed starts at 14 m/s, gains 0.012 m/s per metre and caps at 24 m/s. Jump velocity is 9.2, gravity 24, slide duration 0.6 s and lane easing 14/s. Contact uses 0.4 m longitudinal and 0.52 lanes lateral. Shuttle and cart lengths are 11 and 2.4 m. Hurdle height is 0.55 m and the gantry beam spans 1.2–1.65 m. The gaps are 22 m between chunks, 32 m before the protected approach and 29 m after a gate.

Previously unspecified settings include 120 simulation ticks per second, up to 12 catch-up ticks, a 42 m opening, two chunks per gate, 0.8 m hurdle depth and 3 m gantry depth. Down in midair applies at least 9.2 m/s of downward speed. A gate reserves the greater of six seconds and two seconds plus one second per 18 characters across its text. Feedback lasts 2.4 simulated seconds. Swipe threshold is 26 px.

## Comments

The first controls script expected an obsolete small-set message. Updating the assertion to match the current eligibility wording let the full script pass. The first automated Match completed in 2.5 s and correctly received zero points. Replaying at a human pace exercised the rewarded path. The controlled-clock gate screenshot intentionally shows a zero-point timing rejection. The wallet receipt screenshot comes from a separate real-time run.
