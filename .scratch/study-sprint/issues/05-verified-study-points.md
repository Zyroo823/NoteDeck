# Task 5 · Server-verified Study Points

Status: ready-for-human

[Campus Line spec](../spec.md) · [Pending verification](../review-task-5/verifying.png) · [Retry](../review-task-5/retry.png) · [Credited receipt](../review-task-5/wallet-receipt.png)

## Try it

Open Games → Study Sprint and choose an eligible set. Steer right past the opening hurdle and gantry. Choose a lane for the first question at about 100 m. Finish the run by hitting an obstacle. The crash screen shows the local review immediately and displays wallet credit after verification. For a set with no Sprint earnings today, one distinct correct prompt earns 3 points when there is room under the shared daily limit.

## Implementation

| Files | Change |
| --- | --- |
| `server/sprint-rounds.ts`, `server.ts`, `src/types/sprint.ts` | Authenticated, rate-limited start and finish. The server checks ownership and current set version, issues opaque choices and stores its private grading key. Finish checks the gate sequence and compares server elapsed time with the issued gate's distance divided by 24 m/s. |
| `server/study-data.ts`, `server/store.ts` | Owner-scoped round records and ledger entries go into one revision-checked save. Legacy stores default to an empty list of Sprint rounds. Account export includes only the owner's round metadata and receipts. Account and set deletion clean up the associated round records. |
| `server/wallet.ts`, `src/types/wallet.ts`, `src/components/StudyProfileView.tsx` | Reuse the ledger and shared UTC-day reward calculation. Add a Sprint transaction label. Each correct distinct prompt earns 3 points, capped at 30 per run, reduced by prior Sprint earnings on that set today and by the shared 200-point daily cap. |
| `src/lib/sprint/questions.ts`, `src/components/sprint/SprintStage.tsx` | Start from the server-issued course and answer choices. Use the learner's frozen cards for immediate local feedback. All wallet decisions use server data. |
| `src/components/sprint/SprintPoints.tsx`, `src/components/sprint/sprint.css` | Display pending verification immediately on crash. Network failures offer a retry, with one timed retry and another attempt when the browser comes back online while results are open. A later finish returns the stored receipt. |
| `server/sprint-rounds.test.ts` | Exercise actual authenticated HTTP handlers and the local store with isolated fixture accounts. |

## Decisions

- Each learner can have three open rounds. A fourth start retires the oldest, following the existing Match approach. Start and finish each allow 20 requests per learner per minute. The server verifies rounds for 30 minutes.
- Start issues all gates that could be reached within those 30 minutes at maximum speed. The measured three-card fixture received 160 gates in 37,791 bytes of uncompressed JSON. A private seed determines the questions, and a separate public seed reproduces the obstacle course. Play can continue locally after the verification window.
- Saving the first receipt releases the private gate keys. Later retries return the same receipt. Retry controls are available on the results screen. There is no persistent offline submission queue across closing the page.

## Verification

- A real-time run in local Chrome at 390 × 844 reached one correct gate and ended in a shuttle collision. After the server saved the credit, the harness dropped the response, interrupted the automatic retry and then allowed a manual retry. Crash results remained visible. The wallet confirmation appeared only when the browser received the receipt. The three finish submissions had identical answers. The points endpoint returned one Sprint transaction and a balance of 3. The built-client pass reported zero page JavaScript errors.
- HTTP tests checked ownership, expiry, open rounds, opaque choices, invalid and unordered answers, impossible travel despite a large client timestamp, mixed correct and wrong answers, duplicate and concurrent finish, distinct prompts, run cap, same-set UTC-day improvements, shared cap and partial credit. The tests also checked private export and set/account deletion.
- All 99 Node tests passed, including the existing assessment, Match and wallet coverage. TypeScript passed via `npm run lint`. The production build passed in a temporary directory. Sprint's lazy JavaScript was 33.67 kB (12.39 kB gzip), and its CSS was 6.70 kB (2.00 kB gzip). Vite reported its existing configuration and main-bundle size notices.
- Verification used the local JSON store. PostgreSQL contention on a live database, physical-device behavior and deployed hosting were not exercised. The existing PostgreSQL storage path uses the same revision-checked write interface.

## Comments

Initial checks found duplicate Sprint declarations in the storage type and a deletion test expecting 204 from an existing route that returns 200. Both were corrected. The first browser pass also surfaced a development WebSocket port conflict. The final playtest used the built client and the real local API. Task 6 awaits gameplay approval.
