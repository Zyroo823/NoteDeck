# Milestone 2 — Generated Tests

Generate an easy-to-medium Test from the same study source as the flashcards and guide. Validate the generated questions on the server. Save them with the set when the generation job is saved. The Test tab shows multiple question cards and submits choice IDs through the existing attempt interface.

Keep grading keys out of generation previews, set details, and account exports. Editing preview flashcards or the guide does not rewrite questions generated from the original study source. Sets without a saved generated Test show an availability message. Historical flashcard assessment results remain in history. The focused presentation belongs to Mock Test.

Show the set title and answered count in a persistent header. Label each card with its position and total, and group its radio choices under its prompt. Show four large choices per generated question in a two-column desktop grid and a single column on narrow screens. Provide one submission action after the last card. Question-list navigation, settings and printing are optional follow-ups.

UI/UX Pro Max guidance for the Test tab includes labelled radio groups, a visible answered count, focusable error feedback, and recovery that retains answers after a network error. Use NoteDeck's existing colors and typography.

## Verification

The HTTP tests simulate Gemini at the network boundary. They check regeneration after malformed output, save a private key, and submit the issued questions. Browser checks exercise the continuous Test at 1440 and 390 pixels, the manual-set availability message, sticky progress, required-answer validation and verified results restored after reload.
