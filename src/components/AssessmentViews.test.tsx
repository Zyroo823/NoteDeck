import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FocusedMockTestView, ScrollableTestView } from "./AssessmentViews";

const questions = ["Review one", "Review two"].map((prompt, i) => ({
  id: String(i), prompt, choices: ["A", "B", "C", "D"].map(id => ({ id, label: id })),
}));
const props = { questions, answers: { "1": "A" }, onSelect() {}, onSubmit() {}, headingRef: { current: null } };

test("Test renders every numbered question and one final submission", () => {
  const html = renderToStaticMarkup(<ScrollableTestView {...props} title="Study set" missing={false} />);
  assert.equal(html.match(/<fieldset/g)?.length, 2);
  assert.equal(html.match(/type="radio"/g)?.length, 8);
  assert.match(html, /Study set/);
  assert.match(html, /1 \/ 2 answered/);
  assert.match(html, /2 of 2/);
  assert.match(html, /Submit Test/);
  assert.doesNotMatch(html, /Next question/);
});

test("Mock Test opens on just the first scenario with focused navigation", () => {
  const html = renderToStaticMarkup(<FocusedMockTestView {...props} />);
  assert.equal(html.match(/<fieldset/g)?.length, 1);
  assert.match(html, /Review one/);
  assert.doesNotMatch(html, /Review two|Submit Mock Test/);
  assert.match(html, /Next question/);
});

test("Mock Test feedback submits first, then locks the answer and highlights the correct choice", () => {
  const feedback = { enabled: true, onCheck: async () => {} };
  const single = { ...props, questions: [questions[0]], answers: { "0": "A" } };
  const ready = renderToStaticMarkup(<FocusedMockTestView {...single} feedback={feedback} />);
  assert.match(ready, /Submit answer/);
  assert.doesNotMatch(ready, /<fieldset[^>]*disabled/);
  const locked = renderToStaticMarkup(<FocusedMockTestView {...single} feedback={{ ...feedback, lockedAnswers: [{ questionId: "0", choiceId: "A", isCorrect: false, feedback: { correctChoice: "B", explanation: "" } }] }} />);
  assert.match(locked, /<fieldset[^>]*disabled/);
  assert.match(locked, /Wrong/);
  assert.match(locked, /Correct answer/);
  assert.match(locked, /Finish Mock Test/);
});
