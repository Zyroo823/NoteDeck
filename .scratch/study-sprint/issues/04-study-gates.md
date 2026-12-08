# Task 4 · Flashcard gates and local results

Status: ready-for-human

[Sprint spec](../spec.md) · [Desktop question](../review-task-4/desktop-question.png) · [Answer feedback](../review-task-4/desktop-feedback.png) · [Results](../review-task-4/desktop-results.png) · [Phone question](../review-task-4/phone-long-question.png)

## Try the run

Start NoteDeck with `npm run dev`. Open **Games → Study Sprint → Choose a set**, pick an eligible set and start. An easy way to see the first question is to move right before the opening hurdle and stay there through the overhead gantry. The first question appears at about 100 m. Steer into the lane named in the panel to answer. After a collision, review the correct count, distance, crash reason and missed questions.

## Implementation

| Files | Change |
| --- | --- |
| `src/lib/sprint/eligibility.ts`, `server.ts`, `src/types/api.ts`, `src/components/GamesView.tsx` | Normalize complete pairs, deduplicate, pick one direction per set and explain eligibility in the owned-set picker. Sets averaging over 120 characters on both sides open in Flashcards for self-paced reading. |
| `src/lib/sprint/questions.ts`, `src/lib/sprint/questions.test.ts` | Freeze set data and deterministically build shuffled prompt cycles and three distinct choices. All answers valid for the shown prompt are excluded from the distractor pool. Skip prompts that lack two safe distractors. A set with only one usable prompt gets an explanation because the next gate would immediately repeat it. |
| `src/lib/sprint/run.ts`, `src/lib/sprint/physics.ts` | Attach a question to its course gate. At the crossing, sample the runner’s lateral position within the simulation step, record the occupied lane once and update the local score. |
| `src/components/sprint/SprintCourse.tsx`, `courseCanvas.ts`, `sprint.css` | Show the HTML prompt and ordered lane labels on approach, draw scaled signs, show brief answer feedback and announce the outcome in a polite live region. Long gate signs abbreviate after 15 characters plus an ellipsis. Full labels remain accessible in the HTML panel. |
| `src/components/sprint/SprintStage.tsx` | Start from freshly read cards, keep that snapshot through the run, show results and recheck the latest set on replay. |

## Timing and phone layout

Short gates reserve at least six seconds. Longer gates reserve two seconds plus one second per 18 characters across the prompt and choices, when that exceeds the minimum. Answer feedback lasts 2.4 seconds of simulated play. The 320 × 740 phone capture used a long prompt whose content occupied 218 CSS pixels in a 141-pixel scroll region. The overflow hint appeared above the three labels. There was still time to answer after six seconds. The measured interval from the browser check near approach entry to scoring was about 22 seconds for this example.

## Verification

- Signed-in desktop Chrome at 1280 × 800 displayed the question and matching Canvas labels. The browser run missed the first gate, answered the second correctly and crashed. The results showed 1 / 2 and exactly one missed question with its selected and correct answers.
- The set was edited through the real local API during that run. Its existing questions kept the original wording. Replay loaded the edit and reset the score. A long-on-both-sides set opened in Flashcards from the Games picker.
- In Chrome touch emulation at 320 × 740, the full long prompt could scroll, the page fit horizontally and a swipe selected the correct answer. The browser checks observed the live-region text and reported zero page JavaScript errors. They used an isolated local data store and a controlled browser clock. Physical-phone reading comfort, real screen-reader speech and production hosting remain unverified.
- All 93 Node tests, `npm run lint` and `npm run build` passed. The lazy Sprint stage measured 30.49 kB of JavaScript (11.30 kB gzip) and 6.48 kB of CSS (1.95 kB gzip). The shared eligibility code added 0.78 kB gzip. Vite reported its existing configuration and main-bundle size warnings.

## Comments

- One browser assertion expected precisely six seconds for every short fixture. A combination of longer choices requested 6.39 seconds. The rerun checked the intended minimum and passed. The final build output was moved into the temporary verification directory after one invocation used the wrong output path.
- Task 4 stops at local scoring. Server verification and wallet credit belong to Task 5.
