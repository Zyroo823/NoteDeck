import { Skeleton, SkeletonFrame } from "./Skeleton";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Check, CircleCheck, CircleX } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { AssessmentQuestion, VerifiedResult } from "@/src/types/assessment";

export const assessmentStyles = {
  panel: "rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]",
  muted: "text-slate-600 dark:text-slate-400",
  primary: "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-55",
};
const { panel, muted, primary } = assessmentStyles;
const secondary = "min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-100 disabled:opacity-55 dark:border-slate-700 dark:hover:bg-[#1C2336]";
type GradedAnswer = VerifiedResult["answers"][number];

interface ViewProps {
  questions: AssessmentQuestion[];
  answers: Record<string, string>;
  onSelect: (questionId: string, choiceId: string) => void;
  onSubmit: () => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

function QuestionCard({ question, number, total, grid = false, selected, onSelect, disabled = false, graded }: {
  question: AssessmentQuestion;
  number: number;
  total: number;
  grid?: boolean;
  selected?: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
  graded?: GradedAnswer;
}) {
  return (
    <article className={panel}>
      <fieldset className="min-w-0" disabled={disabled}>
        <legend className="sr-only">Question {number}: {question.prompt}</legend>
        <span className={`font-mono-nums text-xs font-medium ${muted}`}>Question {number} of {total}</span>
        <h3 id={`question-${question.id}`} tabIndex={-1} className="mt-1 wrap-anywhere text-lg font-bold">{question.prompt}</h3>
        {question.kind === "identification" ? <label className="mt-4 block text-sm font-medium">Your answer
          <input value={selected ?? ""} onChange={event => onSelect(event.target.value)} maxLength={500} autoComplete="off" autoCapitalize="none" spellCheck={false} className="mt-1 block min-h-12 w-full rounded-xl border border-slate-300 bg-white px-3 text-base dark:border-slate-700 dark:bg-[#0B0E17]" />
        </label> : <div className={grid ? "mt-6 grid gap-3 md:grid-cols-2" : "mt-4 grid gap-2"}>
          {question.choices.map((choice, index) => {
            const checked = selected === choice.id;
            const correct = graded && (graded.isCorrect ? checked : choice.label === graded.feedback?.correctChoice);
            const wrong = graded && !graded.isCorrect && checked;
            return (
              <label key={choice.id} className={`${grid ? "min-h-14" : "min-h-12"} ${disabled ? "cursor-default" : "cursor-pointer"} flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm [&:has(:focus-visible)]:outline-2 [&:has(:focus-visible)]:outline-offset-2 [&:has(:focus-visible)]:outline-indigo-600 dark:[&:has(:focus-visible)]:outline-indigo-300 ${
                correct ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/35 dark:text-emerald-300"
                  : wrong ? "border-red-500 bg-red-50 font-semibold text-red-800 dark:border-red-500 dark:bg-red-950/35 dark:text-red-300"
                  : checked ? "border-indigo-500 bg-indigo-50 font-semibold dark:border-indigo-400 dark:bg-indigo-500/15"
                  : "border-slate-300 bg-slate-50 hover:border-slate-500 dark:border-slate-700 dark:bg-[#0B0E17] dark:hover:border-slate-400"
              }`}>
                <input className="sr-only" type="radio" name={question.id} checked={checked} onChange={() => onSelect(choice.id)} />
                <span aria-hidden="true" className={`grid size-7 shrink-0 place-items-center rounded-md border font-mono-nums text-xs font-semibold ${
                  correct ? "border-transparent bg-emerald-700 text-white" : wrong ? "border-transparent bg-red-700 text-white" : checked ? "border-transparent bg-[#494bd2] text-white" : "border-slate-300 text-slate-600 dark:border-slate-600 dark:text-slate-400"
                }`}>{String.fromCharCode(65 + index)}</span>
                <span className="min-w-0 flex-1 wrap-anywhere">{choice.label}</span>
                {correct ? <CircleCheck aria-hidden="true" className="size-4 shrink-0" /> : wrong ? <CircleX aria-hidden="true" className="size-4 shrink-0" /> : checked && <Check aria-hidden="true" className="size-4 shrink-0 text-indigo-700 dark:text-indigo-300" />}
              </label>
            );
          })}
        </div>}
      </fieldset>
    </article>
  );
}

export function ScrollableTestView({ questions, answers, onSelect, onSubmit, headingRef, title, missing }: ViewProps & {
  title: string;
  missing: boolean;
}) {
  const answered = Object.values(answers).filter(answer => answer.trim()).length;
  return <section aria-label="Test" className="skeleton-content mx-auto max-w-3xl space-y-5">
    <header className="assessment-progress sticky top-16 z-20 flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#141926]">
      <h2 ref={headingRef} tabIndex={-1} title={title} className="min-w-0 truncate font-semibold">{title} · Test</h2>
      <span aria-live="polite" aria-atomic="true" className={`shrink-0 font-mono-nums text-xs sm:text-sm ${muted}`}>{answered} / {questions.length} answered</span>
    </header>
    {missing && answered < questions.length && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Answer each question before submitting.</p>}
    {questions.map((question, i) => <QuestionCard key={question.id} question={question} number={i + 1} total={questions.length}
      grid selected={answers[question.id]} onSelect={choiceId => onSelect(question.id, choiceId)} />)}
    <div className="flex justify-end"><button type="button" className={primary} onClick={onSubmit}>Submit Test</button></div>
  </section>;
}

function AnswerFeedback({ answer }: { answer: GradedAnswer }) {
  const reducedMotion = useReducedMotion() || (typeof document !== "undefined" && document.documentElement.dataset.reduceMotion === "true");
  const Icon = answer.isCorrect ? CircleCheck : CircleX;
  return <motion.div role="status" initial={reducedMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }}
    className={`flex items-start gap-3 rounded-xl border p-4 ${answer.isCorrect
      ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-300"
      : "border-red-200 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950/35 dark:text-red-300"}`}>
    <Icon aria-hidden="true" className="size-5 shrink-0" />
    <div className="min-w-0 flex-1 space-y-2">
      <p className="text-sm font-bold">{answer.isCorrect ? "Correct" : "Wrong"}</p>
      {!answer.isCorrect && <div className="rounded-lg bg-white/80 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
        <p className="text-xs font-medium">Correct answer</p>
        <p className="mt-1 font-semibold wrap-anywhere">{answer.feedback?.correctChoice}</p>
      </div>}
    </div>
  </motion.div>;
}

export function FocusedMockTestView({ questions, answers, onSelect, onSubmit, headingRef, instructions, submitting = false, feedback }: ViewProps & {
  instructions?: string;
  submitting?: boolean;
  feedback?: { enabled: boolean; lockedAnswers?: GradedAnswer[]; onCheck: (question: AssessmentQuestion, value: string) => Promise<void> };
}) {
  const [index, setIndex] = useState(() => Math.max(0, questions.findIndex(q => !feedback?.lockedAnswers?.some(answer => answer.questionId === q.id))));
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState("");
  const focusQuestion = useRef(false);
  const question = questions[index];
  const locked = feedback?.lockedAnswers?.find(answer => answer.questionId === question.id);
  const needsCheck = feedback?.enabled && !locked;
  const answered = Object.keys(answers).length;
  function navigate(next: number) {
    focusQuestion.current = true;
    setCheckError("");
    setIndex(next);
  }
  async function checkAnswer() {
    if (!feedback || checking) return;
    setChecking(true);
    setCheckError("");
    try {
      await feedback.onCheck(question, answers[question.id]);
    } catch (error) {
      setCheckError(error instanceof Error ? error.message : "Couldn't check your answer. Try again.");
    } finally {
      setChecking(false);
    }
  }
  function finish() {
    const unanswered = feedback && questions.findIndex(q => !answers[q.id]?.trim());
    if (typeof unanswered === "number" && unanswered >= 0) navigate(unanswered);
    else onSubmit();
  }
  useLayoutEffect(() => {
    if (focusQuestion.current) {
      document.getElementById(`question-${question.id}`)?.focus();
      focusQuestion.current = false;
    }
  }, [question.id]);
  return <section aria-label="Mock Test" className="skeleton-content mx-auto max-w-3xl space-y-4">
    <div className={panel}>
      <h2 ref={headingRef} tabIndex={-1} className="font-semibold">Mock Test</h2>
      <p className={`mt-1 text-sm ${muted}`}>{instructions ?? (feedback?.enabled ? "Submit each answer to see immediate feedback." : "Choose the best answer. Review explanations when you finish.")}</p>
      <p className={`mt-3 font-mono-nums text-xs ${muted}`}>{answered} of {questions.length} answered</p>
      <progress value={answered} max={questions.length} aria-label="Questions answered" className="quiz-progress mt-2 block h-1.5 w-full overflow-hidden rounded-full" />
    </div>
    <QuestionCard question={question} number={index + 1} total={questions.length} selected={answers[question.id]} onSelect={id => onSelect(question.id, id)} disabled={Boolean(locked) || checking} graded={feedback?.enabled ? locked : undefined} />
    {locked && feedback?.enabled && <AnswerFeedback key={question.id} answer={locked} />}
    {checkError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{checkError}</p>}
    <div className="flex justify-between gap-3">
      <button type="button" disabled={index === 0 || checking} className={secondary} onClick={() => navigate(index - 1)}>Back</button>
      {needsCheck || checking ? <button type="button" className={primary} disabled={checking || !answers[question.id]?.trim()} onClick={checkAnswer}>{checking ? "Checking…" : "Submit answer"}</button>
        : index === questions.length - 1
          ? <button type="button" className={primary} disabled={submitting} onClick={finish}>{submitting ? "Submitting…" : locked && feedback?.enabled ? "Finish Mock Test" : "Submit Mock Test"}</button>
          : <button type="button" className={primary} disabled={!answers[question.id]} onClick={() => navigate(index + 1)}>{locked && feedback?.enabled ? "Next" : "Next question"}</button>}
    </div>
  </section>;
}

export function AssessmentQuestionsSkeleton({ focused = true }: { focused?: boolean }) {
  return <SkeletonFrame label="Loading questions" className={focused ? "mx-auto max-w-3xl space-y-4" : "mx-auto max-w-3xl space-y-5"}>{focused ? <div className={panel}>
      <Skeleton className="h-6 w-32" />
      <Skeleton className="mt-1 h-5 w-4/5" />
      <Skeleton className="mt-3 h-4 w-28" />
      <Skeleton className="mt-2 h-1.5 w-full rounded-full" />
    </div> : <header className="assessment-progress flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#141926]">
      <Skeleton className="h-6 w-1/2" />
      <Skeleton className="h-5 w-24" />
    </header>}{Array.from({ length: focused ? 1 : 3 }, (_, index) => <div key={index}>
      <article className={panel}>
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-1 h-7 w-4/5" />
        <div className={focused ? "mt-4 grid gap-2" : "mt-6 grid gap-3 md:grid-cols-2"}>
          {Array.from({ length: 4 }, (_, index) => <div key={index} className={"flex items-center gap-3 rounded-xl border border-slate-300 px-3 py-2.5 dark:border-slate-700 " + (focused ? "min-h-12" : "min-h-14")}>
            <Skeleton className="size-7" />
            <Skeleton className="h-5 w-2/3" />
          </div>)}</div>
      </article>
    </div>)}<div className={focused ? "flex justify-between gap-3" : "flex justify-end"}>{focused && <Skeleton variant="rect" className="h-11 w-20" />}<Skeleton variant="rect" className="h-11 w-32" />
    </div>
  </SkeletonFrame>;
}
