# Milestone 1 — server-graded assessments

An assessment question source supplies a private snapshot. Presentation uses opaque question and choice IDs. A submission carries exactly one choice per issued question. The server grades and persists one completion before returning feedback. Milestone 1 uses existing flashcard questions to exercise this interface. Generation belongs to the subsequent Test and Mock Test milestones.

## Presentation contracts

- **Test** uses a continuous page of numbered cards. Its persistent header shows the set title and the number of answered questions out of the issued total. Generated questions have four choices in a desktop two-column grid that becomes one column on narrow screens. A set without a saved generated Test shows an availability message.
- **Mock Test** inherits the original TestMode design. Its focused view presents one scenario at a time with progress, Back and Next, and final submission. Generating a Mock Test is a separate learner action.
- Use distinct active-question views, `ScrollableTestView` and `FocusedMockTestView`. Both share the attempt lifecycle, choice controls and result rendering. Open Test at `/sets/:id?mode=test` and Mock Test at `/mock-test?setId=<id>`.

## Interface and acceptance

- Authenticated `POST /api/assessments` with `{setId}` opens or resumes the owner's pending attempt for that set. `GET /api/assessments/:id` loads its questions or completed result. Reads and writes require the owner. Mutations require same origin.
- `POST /api/assessments/:id/submit` takes `{answers: [{questionId, choiceId}]}`. Reject invalid, missing, duplicate, unknown or cross-question choices and unexpected fields. Exact retries, including a different array order, return the same result. A conflicting resubmission gets 409.
- Preserve the issued questions across card edits and removals. Set deletion removes its attempts. An empty question source cannot start a new attempt. Keep at most one pending run per learner, set and assessment mode. An open attempt expires after 24 hours. Loading or submitting it returns 410 until a new start replaces it, after which its old ID returns 404. Verified results remain retrievable.
- Start/load expose prompts and choices. Completion exposes score, total and feedback on selected answers. Retain the private issued snapshot, key, final selections and timestamps for audit. Account export includes the learner's attempt data with private key fields omitted. Account deletion removes active and completed attempts.
- Preserve historical set and practice test rows and their display. Only new server-graded completions have verification evidence. Retire the score-write endpoint. Save the completion and close the pending attempt in the same revision-checked write.
- Verify through the assessment, set history and account HTTP interfaces on isolated storage. These cover authentication, ownership, grading, invalid input, retry behavior and old-format records. Run type checking, project tests and build.

## Next milestone

Generate and save easy-to-medium Test questions with AI study material, then present them in multi-question cards through this interface. The harder scenario-based Mock Test and the Match, Study Sprint and Quiz Defender games follow separately. Study Points, purchases, cosmetics, levels and leaderboards are later work.
