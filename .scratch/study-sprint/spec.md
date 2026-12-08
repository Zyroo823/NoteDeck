# Study Sprint · Campus Line

Study Sprint is an endless three-lane runner built around a learner’s saved flashcards. The student runs automatically, changes lanes, jumps low hurdles and slides under overhead gantries. Shuttles and freight carts block their lanes. Crossing one of three answer gates selects the answer in that lane. A wrong answer allows play to continue. A collision ends the run.

[Campus Line storyboard](./campus-line-storyboard.png) · [Task 1 review and verification](./issues/01-game-logic.md) · [Earlier spec and recall prototype discovery, archived in full](./prior-spec-2026-11-30.md)

## Course and simulation

The TypeScript module in `src/lib/sprint/` owns the rules. It accepts a seed, input actions and elapsed time. React, Canvas, browser events, network requests and wallet access belong to their respective callers. A frame supplies input times in milliseconds from its start. An input between two simulation ticks takes effect at the following tick boundary. Course generation and, in Task 4, question order must be reproducible from the seed and the same card snapshot. The course sequence must be independent of how often the display redraws.

| Rule | Starting value and behavior |
| --- | --- |
| Lanes | −1, 0, 1. Start in the center. Each left or right action moves the target by one lane, clamped at the edges. The body eases toward its target at 14 per second and can steer in any pose. |
| Timing | 120 fixed steps per second. Process up to 12 steps per frame, carrying fractions of a step. A 100 ms delay is fully simulated. Excess elapsed time on a longer stall is dropped without advancing distance. |
| Speed | Start at 14 m/s. Add 0.012 m/s for every metre travelled, up to 24 m/s. |
| Jump and slide | Launch upward at 9.2 m/s with gravity of 24 m/s². Peak height is about 1.76 m and airtime is about 0.77 s. A ground slide lasts 0.6 s. Down in the air gives at least 9.2 m/s downward velocity and starts a full slide on landing. A new jump requires the runner to be standing. |
| Contact | Use the runner’s actual lateral position and pose during the step. Extend each hazard from its near end to its far end by 0.4 m on either side. Lateral contact begins within 0.52 lane widths of its center. Freeze at the first contact and retain the obstacle kind as the crash reason. |
| Shuttle and freight cart | The shuttle occupies 11 m and the cart occupies 2.4 m. Each blocks its lane at every height, from front to back. Playable obstacles have fixed track positions. |
| Low hurdle | The crossbar is 0.55 m high. The initial footprint is 0.8 m long. Stay above it throughout contact or use another lane. |
| Overhead gantry | The beam spans 1.2 to 1.65 m above the track. The initial footprint is 3 m long. Remain in a ground slide throughout contact or use another lane. A standing or airborne runner collides. |
| Perspective | Canvas 2D projects with `scale = F / (F + z)`, F = 20 and about 130 m of visible track. Projection belongs to Task 2. |

Use a small library of hand-authored chunks. Present a single example of each obstacle type before introducing mixed patterns. Later chunks may require a jump, slide or a change of lane between rows. The authoring validator must produce inputs that survive each chunk from all three starting lanes at both 14 and 24 m/s, using the production movement and collision rules. Keep enough space for successive chunks to recover.

Task 1 starts the first obstacle at 42 m, leaving about three seconds for the future swipe guide. Two obstacle chunks precede each gate. Measure spacing from the farthest obstacle tail. Leave 22 m to the next obstacle chunk, or 32 m to the beginning of a gate’s reading window. All three lanes stay clear for the entire reading window and for about 29 m after the gate line. Reserve about six seconds for a short question and extend it for longer text. The 32 m lead-in and the reading window serve different purposes. At 24 m/s, six seconds alone requires 144 m of clear approach. Tasks 2 and 4 must allow the HTML prompt to appear even when the gate geometry is beyond the drawing horizon.

## Entry, presentation and input

Use the existing Games entry, the owner-scoped library and set detail reads, the full-screen Match stage pattern, existing design tokens and `ConfirmDialog`. The custom router and production HTML-route allowlist both need the encoded `/sets/:id/sprint` route. Lazy-load the Sprint stage and report its production chunk size.

| Screen | What the learner can see and do |
| --- | --- |
| Games and picker | Find Sprint beside Match, see the course preview and choose a set. Show owned sets, card counts and a plain explanation of eligibility. Handle loading, an empty library, small sets, a changed or removed set, network failures and lost authorization. |
| Ready | Show the selected set, a still course preview, controls, **Start run** and **Change set**. Start after a 3, 2, 1 countdown. Show a short swipe guide before the first obstacle. |
| Running | Display distance, correct count and **Pause**. Place the stage above the app shell using `fixed inset-0`. Keep the floating assistant below the stage or hide its button. Confirm before leaving a round in progress. |
| Paused | Freeze the course when the learner pauses, the tab becomes hidden or the window loses focus. Offer **Resume**, **Restart run** and **Exit to Games**. An explicit resume starts a short countdown before movement. |
| Results | Show distance, correct answers out of gates reached, crash reason and missed prompts with the chosen and correct answers. Explain when zero gates were reached. Offer **Play again** and **Choose a set**. The review can scroll normally. |

Phone input uses pointer events on the course. At the first crossing of about 26 CSS pixels, use the dominant axis and fire once per gesture. Taps and shorter drags have no effect. Swipes left and right change lanes, up jumps, and down slides or fast-falls. On desktop use A/Left, D/Right, W/Up and S/Down. Escape pauses. Ignore `event.repeat`. Optional labeled tap controls are an accessibility setting, off by default on phones.

Use `100dvh` and safe-area insets. Scope `touch-action: none` to the course. Keep menus keyboard accessible with visible focus and a status announcement for state changes. Announce answers in short sentences through a polite live region. Keep the distance and timer silent. Reduced motion removes camera shake and decorative motion while retaining the movement cues used to play.

## Study gates and local results

Freeze the selected set’s cards when a run starts. Play again fetches fresh cards. Exclude cards missing text on either side. Trim, collapse whitespace and compare case-insensitively when deduplicating. Require at least three distinct playable pairs. Compare average text length once per set. The shorter side supplies all lane labels and the longer side supplies the prompts. In a tie, use terms as labels. If both sides average more than about 120 characters, mark the set as a poor fit and explain the issue. Task 4 will report the phone layout and the proposed action for that learner, such as opening Flashcards.

For a shown prompt, choose one valid answer and two distinct distractors from the same set. Build the complete normalized prompt-to-answers map before drawing distractors. Exclude every answer associated with that prompt. Shuffle the correct lane. Visit every playable prompt before starting another shuffled cycle, avoiding an immediate repeat across cycles.

Show a stable HTML question panel only on the gate approach. The panel carries the full prompt and three readable labels aligned with their lanes. Repeat the labels on the perspective gates. Record the occupied lane once on crossing the line. Briefly show the correct answer after a miss, then continue the run. Task 4 reports local study accuracy. Wallet verification and its messaging begin in Task 5.

## Server verification and Study Points

Authenticated, rate-limited **POST start** verifies set access, limits open rounds per learner and creates a round with a server start time. Return the round ID, seed and gate list with opaque choice IDs. Store the grading key on the server. Reuse the existing session, set ownership, storage revision and wallet transaction patterns.

Idempotent **POST finish** accepts the ordered list of `{ gateIndex, choiceId, clientTimeMs }`. Verify round ownership, state and server-clock age. Reject an active round older than about 30 minutes. Validate gate order, exclude duplicates and verify that each choice belongs to its issued gate. Grade against the stored key. Check that the elapsed server time permits travel from the start to the gates claimed at the maximum speed. Pauses add elapsed time. Client times, distance and score cannot determine the award. The server uses this timing check in place of replaying movement and collisions.

- Grant 3 Study Points per distinct prompt answered correctly, up to 30 per run. A repeated prompt can earn once. Correct answers before a crash still count.
- On the same set and UTC day, credit only the improvement over Sprint points already granted for that set. Apply the existing shared daily limit of 200 across eligible activities. Credit a partial award when the remaining allowance is smaller.
- Save round completion and the existing wallet transaction atomically. Retry revision conflicts through the current storage mechanism. Repeated or concurrent finishes for a round return the same receipt and award at most once.
- Show crash and review immediately. Display “Verifying Study Points…” while pending. Display “Added to your wallet” only after a receipt confirms a credit. Support a safe retry after network failure. Explain a reduced or zero award due to earlier earnings, the daily limit or an impossible finish time.
- Include Sprint rounds in account export and deletion. Restrict reads and finish to the round owner.

## Canvas and Campus Line art

Task 2 uses Canvas 2D, simple perspective and flat shapes with no new dependency. Draw rails and three lanes through Library Walk, the campus platform and the open skybridge. The ivory shuttle has a teal band, hurdles and gantries are amber, and freight carts are brown. Distinguish the hazards by silhouette and clearance. Show the student’s backpack in idle, run, jump, slide and crash poses. Gameplay objects use flat fills, with no gradient or glow.

Target a mid-range phone. Pre-render static skyline and track-base layers to offscreen canvases once per layout, reuse draw buffers, cull off-screen items and cap device pixel ratio at 2. Reduce background detail first. Report desktop frame time and frame time with 4× CPU throttling.

After gameplay approval, Task 6 can add a library skyline, warm windows, glass reading rooms, a detailed backpack, paired lamps and a destination display on the shuttle. Prefer original code-drawn Canvas or SVG. Load any raster lazily as small WebP files, with transparency where needed. Record its source and prompts in `assets.md` following the [asset provenance issue](../launch-audit/issues/08-asset-provenance.md).

## Changes from the earlier spec

- Replaced the earlier three-stage recall prototype plan with the seven Campus Line review stops. The archived copy preserves the discovery, measurements and previous proposals.
- Specified Canvas 2D, lazy loading, phone performance checks, exact movement and collision values, a reproducible sequence and the passability proof. The shuttle is a stationary full-lane blocker in the approved obstacle set.
- Set the controls, loss-of-focus pause, countdowns, three-pair eligibility, set-wide answer direction, protected reading time and local-only scoring stage.
- Replaced server movement replay and progress checkpoints with the ordered gate submission, server-clock travel check and atomic wallet receipt. Removed the previous personal-best, profile shortcut and replay analytics proposals from the deliverables.

## Review stops

Work on one task at a time on `feat/study-sprint`. Preserve the live working tree. Each task ends with the changed files, how to try it, commands and results, deviations and unverified items. Include screenshots for visual work. Wait for the project owner’s review before starting the next task. Commits require explicit approval. Render deployment is outside this work.

| Task | Deliverable and review evidence |
| --- | --- |
| 1 · Game logic | Pure fixed-step simulation, all four collision volumes, seeded chunk sequence, reserved gate stretches and a replayable passability proof. Use the repository’s Node test runner for jumps, slides, blockers, mid-change collisions, a 100 ms delay, speed limits, deterministic courses and protected approaches. |
| 2 · Placeholder renderer | Draw the Task 1 state and gate frames in Canvas. Provide a development-only course preview. Report desktop and 4× CPU frame time and include screenshots. |
| 3 · Entry, screens and controls | Add Games, the owned-set picker, lazy Sprint route, ready and pause screens, countdowns, HUD and local obstacle play. Verify both keyboard schemes, swipe behavior, focus loss, explicit resume, exit confirmation, errors and accessibility. |
| 4 · Study gates | Add set direction and eligibility, frozen cards, seeded three-lane choices, protected reading time, one selection per crossing, local scoring, results and announcements. Test distractor uniqueness, alternative correct answers, cycle boundaries, snapshot freezing and repeated crossing events. Playtest short and long text on phones. |
| 5 · Verified rewards | Add authenticated start and finish, the private key, time and choice validation, atomic existing-wallet receipts, retry UI, export and deletion. Test grading, impossible timing, daily and run caps, partial awards, same-day improvement, duplicate and concurrent finishes, wrong owner, expiry and tampered IDs. |
| 6 · Approved visual polish | After gameplay approval, build and document the Campus Line art. Check actions and obstacles remain readable over each backdrop. |
| 7 · Final verification | Exercise touch and both desktop schemes, pause and resume, every hazard, correct and wrong gates, crash, replay and reconnect. Check 320, 360, 768 and 1280 px, phone landscape, safe areas, reduced motion, keyboard menus and screen-reader announcements. Measure normal and throttled frames, first-gate jank and the Sprint chunk size. Exercise Match, assessments, wallet, shop and chatbot layering. Run lint, build and all tests. List every tuning change and anything unverified. |

Leaderboards, streak bonuses, difficulty settings, multiplayer, AI-generated Sprint questions, power-ups, lives, badges and 3D models are outside scope. Changes to Match, the shop or the wallet are limited to the existing path required for Sprint credit. If another change becomes necessary, file a ticket under `issues/` and stop for review.
