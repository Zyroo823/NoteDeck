# Connect the Test and Mock Test presentations to server grading

Status: ready-for-agent

Render issued questions, submit choice IDs and show the persisted result. Keep separate presentation adapters for the continuous Test and the focused Mock Test. Support retry and retake. Review the milestone diff and complete the verification in the [spec](../spec.md).

Design covers loading, question navigation, submitting, verification, verified results, reconnect and retry, expiry, stale answers, and unavailable questions. Use the existing Lucide family. Better Icons searches selected `lucide:check` for a selected choice, `lucide:circle-check` and `lucide:circle-x` for feedback, `lucide:rotate-ccw` for retake, `lucide:loader-circle` for pending status, and `lucide:triangle-alert` for recovery. Pair the icons with native radio state or visible text.

## Comments

- 2026-11-25: Completed the server integration as part of the Generated Tests work. Existing sets keep focused question navigation. Both layouts use the same attempt flow.
- 2026-11-25: Product correction supersedes that legacy layout decision. All Tests scroll, including those issued from old sets. Reserve the original focused design for Mock Test. The [Test presentation ticket](../../generated-tests/issues/02-render-test-cards.md) tracks the remaining change.
- 2026-11-25: Presentation implementation is pending approval of the [Test preview](https://p.superdesign.dev/draft/899f34d3-8e6e-4c91-8668-e9a98264b0af) and [Mock Test preview](https://p.superdesign.dev/draft/51aff592-a64d-46a3-b00b-45ec404ce39e).
- 2026-11-26: Implemented the approved views. Test requires saved AI questions and Mock Test uses its separately generated scenarios. Existing history retains the original type of result.
