# Milestone 3 — Mock Test

A Mock Test is generated on request from an owned set's saved notes or, when unavailable, its flashcards. Its harder, exam-like scenarios ask the learner to apply the material. Save its questions and explanations separately from the easy-to-medium Test generated with study material. The Mock Test inherits the original TestMode design and its Back/Next navigation. Show exactly one active question at a time. Reveal the score, correct answers and explanations only after server verification.

- Open Mock Test from the Home, Games, and Study groups section of the desktop sidebar or from the mobile Menu. Choose an eligible study set at `/mock-test`. A selected attempt opens at `/mock-test?setId=<id>`. Existing set links with `mode=mock` still open the standalone view.
- Generation reuses a saved Mock Test. On a provider error, invalid output or material changed during generation, the learner can retry. Generating never starts from a simple page or tab visit.
- Test and Mock Test maintain separate attempts and share the same authenticated issuance, loading, grading and idempotent submission interface. Mock records are identified in history and notifications. Account export excludes unpublished grading keys. Set and account deletion remove the associated assessment records.
- Verify behavior through the authenticated HTTP interface with the existing provider mock and exercise the focused UI in a browser. Timer and Study Points remain later work.

## Verification

- 37 automated tests, type checking and the production build passed. The generation tests use a simulated Gemini response and isolated local storage.
- Browser checks covered the Practice Test entry point, explicit generation, error recovery, one question at a time, keyboard focus after navigation, retained selections across study tabs, graded explanations, and restored results after reload. The screen fit in light and dark themes on narrow portrait and landscape viewports.
- The browser initially found that question focus followed the render by a frame. Focus now moves as the question mounts.
