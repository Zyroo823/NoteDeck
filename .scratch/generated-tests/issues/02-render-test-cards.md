# Present generated Test questions as cards

Status: ready-for-agent

Use a dedicated scrollable Test adapter for saved generated questions. A sticky header shows the set title and answered count. Number each card out of the issued total. Give each question four large radio choices in two columns on desktop and one on mobile. Show an availability message for sets without a saved Test.

Verify that at least two prompts can render together, answers on different cards persist, the count updates once per question, and the user can submit or recover a verified result through the shared attempt interface. Verify keyboard focus and scrolling beneath the sticky header. The focused Mock Test has its own adapter and navigation.

## Comments

- 2026-11-25: The current app selects layout by question source and still uses the focused view for legacy Tests. The corrected design uses study mode for this decision. Implementation is pending approval of the [Test preview](https://p.superdesign.dev/draft/899f34d3-8e6e-4c91-8668-e9a98264b0af).
- 2026-11-25: The preview uses Better Icons selections `lucide:check`, `lucide:loader-circle`, `lucide:circle-check` and `lucide:triangle-alert`. Browser checks covered sticky progress, one and two columns, missing-answer focus, and simulated submission, reconnect and expiry.
- 2026-11-26: Implemented the approved layout and verified both responsive widths against an isolated set. A manual set without generated questions shows the availability message.
