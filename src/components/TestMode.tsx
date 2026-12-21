import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useCallback, useEffect, useRef, useState } from "react";
import { assessmentStyles, FocusedMockTestView, ScrollableTestView, AssessmentQuestionsSkeleton } from "./AssessmentViews";
import { MatchBoard } from "./MatchBoard";
import { MockTestOptions, MockTestSoundControl } from "./MockTestOptions";
import { CircleCheck, CircleX, LoaderCircle, RotateCcw, TriangleAlert } from "lucide-react";
import type { AssessmentMode, AssessmentQuestion, AttemptView } from "@/src/types/assessment";
import { defaultAccountSettings, type AccountSettings } from "@/src/lib/schemas";
import { MIN_IDENTIFICATION_TERMS, MOCK_QUESTIONS, MOCK_TEST_TYPES, MOCK_TEST_TYPE_LABELS, practiceMixTotal, type MockTestType, type PracticeMix } from "@/src/lib/quizFormat";
import { readMockPreference, saveMockPreference, useLofiPlayer } from "@/src/lib/useLofiPlayer";

const { panel, muted, primary } = assessmentStyles;

type Recovery = { message: string; action: "load" | "restart" | "retry" | "refresh" };

class AttemptRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

async function requestAttempt(path: string, body?: unknown) {
  const res = await fetch(path, {
    signal: AbortSignal.timeout(20_000),
    ...(body === undefined ? {} : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null) as { error?: string } | null;
    throw new AttemptRequestError(res.status, data?.error ?? "The test service could not respond. Try again.");
  }
  return await res.json() as AttemptView;
}

function rememberedAttempt(setId: string, mode: AssessmentMode, attemptId?: string) {
  try {
    const key = `notedeck-${mode}:${setId}`;
    if (attemptId) sessionStorage.setItem(key, attemptId);
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function lockedSelections(view: AttemptView) {
  return Object.fromEntries((view.lockedAnswers ?? []).map(answer => [answer.questionId, answer.text ?? answer.choiceId ?? ""]));
}

function QuizClock({ startedAt }: { startedAt: string }) {
  const secondsSinceStart = () => Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000));
  const [elapsed, setElapsed] = useState(secondsSinceStart);
  useEffect(() => {
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - Date.parse(startedAt)) / 1000)));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  return <span role="timer" aria-label="Quiz elapsed time" aria-live="off" className="font-mono-nums">
    {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
  </span>;
}

export function AssessmentSession({ setId, title, active, mode, readyBank = false, mockConfig,
  preferences = defaultAccountSettings, onAttemptSaved, onBankPrepared, practiceCardCount = 0, savedQuestionCount, savedMock = false }: {
  setId: string; title: string; active: boolean; mode: AssessmentMode; readyBank?: boolean; onAttemptSaved: () => void;
  mockConfig?: { readyMockTypes?: MockTestType[]; pendingMockType?: MockTestType; identificationTermCount?: number };
  onBankPrepared?: () => void;
  preferences?: Pick<AccountSettings, "quizTimer">;
  practiceCardCount?: number;
  savedQuestionCount?: number;
  savedMock?: boolean;
}) {
  const [attempt, setAttempt] = useState<AttemptView | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<"loading" | "submitting" | "verifying" | null>(null);
  const showQuestionLoading = useSkeletonLoading(pending === "loading");
  const [recovery, setRecovery] = useState<Recovery | null>(null);
  const [missing, setMissing] = useState(false);
  const [preparedPractice, setPreparedPractice] = useState(false);
  const [preparedMockTypes, setPreparedMockTypes] = useState<MockTestType[]>([]);
  const [mockType, setMockType] = useState(mockConfig?.pendingMockType ?? (savedMock ? mockConfig?.readyMockTypes?.[0] : undefined) ?? "mixed");
  const [practiceFormat, setPracticeFormat] = useState<"multipleChoice" | "identification" | "trueFalse" | "custom">("multipleChoice");
  const [customMix, setCustomMix] = useState<PracticeMix>(() => ({ multipleChoice: Math.ceil(practiceCardCount / 3), identification: Math.floor(practiceCardCount / 3), trueFalse: practiceCardCount - Math.ceil(practiceCardCount / 3) - Math.floor(practiceCardCount / 3) }));
  const [generatingMock, setGeneratingMock] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [showTimer, setShowTimer] = useState(preferences.quizTimer);
  const [showFeedback, setShowFeedback] = useState(() => readMockPreference("feedback") === "true");
  const player = useLofiPlayer();
  const stopSound = player.stop;
  const [showSetup, setShowSetup] = useState(() => mode !== "match" && !rememberedAttempt(setId, mode));
  const [startingRetake, setStartingRetake] = useState(false);
  const initializing = useRef(false);
  const inFlight = useRef(false);
  const focusNext = useRef(false);
  const stateHeading = useRef<HTMLHeadingElement>(null);
  const mock = mode === "mock";
  const match = mode === "match";
  const activity = match ? "Match" : mock ? "Mock Test" : "Practice Test";
  const pendingMockType = attempt?.result || startingRetake ? undefined : mockConfig?.pendingMockType;
  const hasMockBank = mockConfig?.readyMockTypes?.includes(mockType) ||
    preparedMockTypes.includes(mockType) || (mockType === "mixed" && readyBank);
  const bankOnly = savedQuestionCount !== undefined && !practiceCardCount && readyBank;
  const availablePracticeQuestions = bankOnly ? savedQuestionCount : practiceCardCount;
  const customPractice = !bankOnly && !mock && !match && practiceFormat !== "multipleChoice";
  const practiceMix: PracticeMix = practiceFormat === "custom" ? customMix : { multipleChoice: 0, identification: practiceFormat === "identification" ? practiceCardCount : 0, trueFalse: practiceFormat === "trueFalse" ? practiceCardCount : 0 };
  const practiceTotal = customPractice ? practiceMixTotal(practiceMix) : availablePracticeQuestions;
  const invalidMix = !mock && !match && (practiceTotal < 1 || practiceTotal > availablePracticeQuestions);
  const quizReady = mock ? pendingMockType === mockType || hasMockBank : customPractice || readyBank || preparedPractice;
  const needsGeneration = !match && !quizReady && (showSetup || !rememberedAttempt(setId, mode));
  const termCount = mockConfig?.identificationTermCount ?? 0;
  const needsMoreTerms = mock && needsGeneration && mockType === "identification" && termCount < MIN_IDENTIFICATION_TERMS;

  function changeFeedback(enabled: boolean) {
    setShowFeedback(enabled);
    saveMockPreference("feedback", String(enabled));
  }

  useEffect(() => {
    if (!active || showSetup || attempt?.result || recovery) stopSound();
  }, [active, showSetup, attempt?.result, recovery, stopSound]);

  const load = useCallback(async (startFresh = false, focusOnLoad = false) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setRecovery(null);
    setPending("loading");
    const options = {
      setId, mode,
      ...(mode === "match" ? {} : { format: "expanded" }),
      ...(mode === "mock" ? { mockTestType: mockType } : {}),
      ...(customPractice ? { practiceMix } : {}),
    };
    try {
      const previousId = startFresh ? null : rememberedAttempt(setId, mode);
      let view = previousId
        ? await requestAttempt(`/api/assessments/${encodeURIComponent(previousId)}`)
        : await requestAttempt("/api/assessments", options);
      if (previousId && (view.setId !== setId || view.source !== (mode === "match" ? "match" : mode === "mock" ? "mock-test" : "generated-test"))) {
        view = await requestAttempt("/api/assessments", options);
      }
      rememberedAttempt(setId, mode, view.id);
      setAnswers(lockedSelections(view));
      setMissing(false);
      setAttempt(view);
      focusNext.current = focusOnLoad;
    } catch (error) {
      const status = error instanceof AttemptRequestError ? error.status : 0;
      const canRestart = !startFresh && (status === 404 || status === 410);
      setRecovery({
        message: error instanceof AttemptRequestError ? error.message : "Couldn't load the activity. Check your connection and try again.",
        action: status === 409 ? "refresh" : canRestart || startFresh ? "restart" : "load",
      });
      focusNext.current = true;
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  }, [setId, mode, mockType, customPractice, practiceFormat, practiceCardCount, customMix]);

  useEffect(() => {
    if (active && !showSetup && !needsGeneration && !initializing.current) {
      initializing.current = true;
      void load();
    }
  }, [active, needsGeneration, showSetup, load]);

  useEffect(() => {
    if (active && !pending && !generatingMock && focusNext.current && stateHeading.current) {
      stateHeading.current?.focus();
      focusNext.current = false;
    }
  }, [active, attempt, pending, recovery, generatingMock, generationError]);

  async function generate() {
    if (inFlight.current) return;
    inFlight.current = true;
    setGenerationError("");
    setGeneratingMock(true);
    try {
      const response = await fetch(`/api/sets/${encodeURIComponent(setId)}/${mock ? "mock-test" : "practice-test"}`, {
        method: "POST",
        signal: AbortSignal.timeout(mock ? 240_000 : Math.max(240_000, practiceCardCount * 12_000)),
        ...(mock ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mockTestType: mockType }),
        } : {}),
      });
      const body = await response.json().catch(() => null) as { ready?: boolean; error?: string } | null;
      if (!response.ok || !body?.ready) throw new AttemptRequestError(response.status, body?.error ?? `Couldn't prepare the ${activity}. Try again.`);
      if (mock) setPreparedMockTypes(types => [...types, mockType]);
      else setPreparedPractice(true);
      onBankPrepared?.();
      setShowSetup(true);
    } catch (error) {
      setGenerationError(error instanceof AttemptRequestError ? error.message : "Couldn't reach the test service. Try again.");
      focusNext.current = true;
    } finally {
      inFlight.current = false;
      setGeneratingMock(false);
    }
  }

  async function submit() {
    if (!attempt || inFlight.current) return;
    const unanswered = attempt.questions.find(question => !answers[question.id]?.trim());
    if (unanswered) {
      setMissing(true);
      document.getElementById(`question-${unanswered.id}`)?.focus();
      return;
    }
    inFlight.current = true;
    if (mock) stopSound();
    setRecovery(null);
    setPending("submitting");
    const verificationTimer = window.setTimeout(() => setPending("verifying"), 700);
    const path = `/api/assessments/${encodeURIComponent(attempt.id)}`;
    try {
      const payload = { answers: attempt.questions.map(({ id, kind }) => kind === "identification" ? { questionId: id, text: answers[id].trim() } : { questionId: id, choiceId: answers[id] }) };
      let view: AttemptView;
      try {
        view = await requestAttempt(`${path}/submit`, payload);
      } catch (error) {
        if (!(error instanceof AttemptRequestError) || error.status !== 409) throw error;
        // A different tab may already have submitted this attempt.
        view = await requestAttempt(path);
        if (!view.result) {
          if (!mock || !view.lockedAnswers?.length) throw error;
          setAttempt(view);
          setAnswers(previous => ({ ...previous, ...lockedSelections(view) }));
          return;
        }
      }
      setAttempt(view);
      onAttemptSaved();
    } catch (error) {
      const status = error instanceof AttemptRequestError ? error.status : 0;
      setRecovery({
        message: error instanceof AttemptRequestError ? error.message : "Couldn't confirm your result. Reconnect and retry this submission.",
        action: status === 404 || status === 410 ? "restart" : status === 400 ? "load" : "retry",
      });
    } finally {
      window.clearTimeout(verificationTimer);
      focusNext.current = true;
      inFlight.current = false;
      setPending(null);
    }
  }

  async function checkMockAnswer(question: AssessmentQuestion, value: string) {
    if (!attempt) return;
    const answer = question.kind === "identification" ? { questionId: question.id, text: value.trim() } : { questionId: question.id, choiceId: value };
    const view = await requestAttempt(`/api/assessments/${encodeURIComponent(attempt.id)}/feedback`, { answers: [answer] });
    setAttempt(view);
    setAnswers(previous => ({ ...previous, ...lockedSelections(view) }));
  }

  if (showSetup || needsGeneration) {
    return <section className={panel + " skeleton-content"} aria-label={`${activity} options`}>
      <h2 ref={stateHeading} tabIndex={-1} className="font-semibold">{activity} options</h2>
      <p className={`mt-1 text-sm ${muted}`}>
        {mock ? `Very hard · ${MOCK_QUESTIONS} multiple-choice questions · Up to 100 Study Points.` :
          `${practiceTotal} of ${availablePracticeQuestions} available questions · Up to 45 Study Points.`}
        {" "}An unfinished quiz resumes with its original questions.
      </p>
      <form className="mt-3 max-w-xl space-y-3" onSubmit={(event) => {
        event.preventDefault();
        if (invalidMix) return;
        if (needsGeneration) {
          if (!needsMoreTerms) void generate();
          return;
        }
        initializing.current = true;
        setShowSetup(false);
        if (mock) {
          setAttempt(null);
          void player.start();
        }
        void load(startingRetake, true);
      }}>
        {mock && <label className="block text-sm font-medium">
          Question type
          <select value={mockType} disabled={generatingMock || Boolean(pendingMockType)} onChange={(event) => {
            setMockType(event.target.value as MockTestType);
            setGenerationError("");
          }} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-[#0B0E17]">
            {MOCK_TEST_TYPES.filter(type => !savedMock || mockConfig?.readyMockTypes?.includes(type)).map(type => <option key={type} value={type}>{MOCK_TEST_TYPE_LABELS[type]}</option>)}
          </select>
        </label>}
        {!mock && !match && !bankOnly && <>
          <label className="block text-sm font-medium">
            Question type
            <select value={practiceFormat} disabled={generatingMock} onChange={event => { setPracticeFormat(event.target.value as typeof practiceFormat); setGenerationError(""); }} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base dark:border-slate-700 dark:bg-[#0B0E17]">
              <option value="multipleChoice">All Multiple Choice</option>
              <option value="identification">All Identification (written answers)</option>
              <option value="trueFalse">All True or False</option>
              <option value="custom">Custom question mix</option>
            </select>
          </label>
          {practiceFormat === "custom" && <fieldset className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <legend className="mb-2 text-sm font-medium">Number of questions per type</legend>
            {([ ["multipleChoice", "Multiple choice"], ["identification", "Identification"], ["trueFalse", "True or false"] ] as const).map(([key, label]) => <label key={key} className="min-w-0 text-sm">
              {label}
              <input type="number" inputMode="numeric" min={0} max={practiceCardCount} step={1} value={customMix[key]} onChange={event => setCustomMix(mix => ({ ...mix, [key]: Math.max(0, Math.min(practiceCardCount, Math.floor(Number(event.target.value) || 0))) }))} className="mt-1 block min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-base dark:border-slate-700 dark:bg-[#0B0E17]" />
            </label>)}
          </fieldset>}
          {invalidMix && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{practiceCardCount ? `Choose 1–${practiceCardCount} questions in total.` : "Add a complete flashcard to start a Practice Test."}</p>}
          {customPractice && <p className={`text-sm ${muted}`}>Questions are made directly from your flashcards. Identification uses typed answers.</p>}
        </>}
        {needsMoreTerms && <p className={`text-sm ${muted}`}>
          All Identification needs {MIN_IDENTIFICATION_TERMS} distinct flashcard terms with definitions. This set has {termCount}.
        </p>}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={showTimer} onChange={(event) => setShowTimer(event.target.checked)} className="size-5 accent-indigo-600" />
          Show elapsed time
        </label>
        {mock && <MockTestOptions feedback={showFeedback} onFeedbackChange={changeFeedback} player={player} />}
        <button className={primary} type="submit" disabled={generatingMock || needsMoreTerms || invalidMix}>
          {generatingMock ? "Generating…" : needsGeneration ? generationError ? "Retry generation" : `Prepare ${activity}` : pendingMockType ? `Resume ${activity}` : `Start ${activity}`}
        </button>
        {generatingMock && <p role="status" className={`text-sm ${muted}`}>Creating and checking questions.</p>}
        {generationError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{generationError}</p>}
      </form>
    </section>;
  }

  if (showQuestionLoading || (!attempt && !recovery && !pending)) return <AssessmentQuestionsSkeleton focused={mock} />;
  if (pending) {
    const label = pending === "submitting" ? "Submitting answers…" : pending === "verifying" ? "Waiting for your verified result…" : `Loading ${activity}…`;
    return <div role="status" className={`${panel} flex min-h-36 items-center justify-center gap-3 text-sm ${muted}`}>
      <LoaderCircle aria-hidden="true" className="size-5 text-indigo-600 motion-safe:animate-spin dark:text-indigo-300" />{label}
    </div>;
  }

  if (recovery) {
    return <div className={panel}>
      <div role="alert" className="mb-4">
        <h2 ref={stateHeading} tabIndex={-1} className="flex items-center gap-2 font-semibold">
          <TriangleAlert aria-hidden="true" className="size-5 shrink-0 text-amber-700 dark:text-amber-400" />{activity} needs attention
        </h2>
        <p className={`mt-1 text-sm ${muted}`}>{recovery.message}</p>
      </div>
      <button type="button" className={primary} onClick={() => {
        if (recovery.action === "retry") void submit();
        else if (recovery.action === "refresh") {
          try { sessionStorage.removeItem(`notedeck-${mode}:${setId}`); } catch { /* Storage may be disabled. */ }
          window.location.reload();
        } else if (recovery.action === "restart" && (mock || (!quizReady && !match))) {
          setStartingRetake(true);
          setShowSetup(true);
        } else void load(recovery.action === "restart", true);
      }}>{recovery.action === "retry" ? "Retry submission" : recovery.action === "restart" ? `Start new ${activity}` : recovery.action === "refresh" ? "Refresh Mock Test options" : `Reload ${activity}`}</button>
    </div>;
  }

  if (!attempt) return null;
  const { questions, result } = attempt;
  if (result) {
    const results = new Map(result.answers.map(answer => [answer.questionId, answer]));
    return <section aria-label={`${activity} result`} className="space-y-4">
      <div className={`${panel} flex flex-wrap items-center justify-between gap-4`}>
        <div>
          <h2 ref={stateHeading} tabIndex={-1} className={`text-sm font-semibold ${muted}`}>Verified result</h2>
          <p className="mt-1 font-mono-nums text-3xl font-bold">{Math.round(result.score / result.total * 100)}%</p>
          <p className={`text-sm ${muted}`}>{result.score} of {result.total} correct</p>
          <p className="mt-2 text-sm font-semibold text-indigo-700 dark:text-indigo-300">
            {result.pointsEarned > 0 ? `+${result.pointsEarned} Study Points` : "No additional Study Points"}
          </p>
        </div>
        <button className={primary} type="button" onClick={() => {
          if (match) void load(true, true);
          else {
            setStartingRetake(true);
            setShowSetup(true);
          }
        }}>
          <RotateCcw aria-hidden="true" className="size-4" />{match ? "Play again" : mock ? "Retake Mock Test" : "Retake test"}
        </button>
      </div>
      {questions.map((question, i) => {
        const answer = results.get(question.id);
        const Icon = answer?.isCorrect ? CircleCheck : CircleX;
        return <article key={question.id} className={panel}>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <span className={`font-mono-nums text-xs font-medium ${muted}`}>{match ? "Pair" : "Question"} {i + 1}</span>
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${answer?.isCorrect
              ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
              <Icon aria-hidden="true" className="size-4" />{answer?.isCorrect ? "Correct" : "Incorrect"}
            </span>
          </div>
          <h3 className="mt-1 wrap-anywhere font-bold">{question.prompt}</h3>
          <p className={`mt-2 wrap-anywhere text-sm ${muted}`}>Your answer: {question.kind === "identification" ? answer?.text : question.choices.find(choice => choice.id === answer?.choiceId)?.label}</p>
          {answer?.feedback && <div className="mt-3 space-y-1 border-t border-slate-200 pt-3 text-sm wrap-anywhere dark:border-slate-700">
            <p><strong>Correct answer:</strong> {answer.feedback.correctChoice}</p>
            {answer.feedback.explanation && <p className={muted}>{answer.feedback.explanation}</p>}
          </div>}
        </article>;
      })}
    </section>;
  }

  if (match) return <MatchBoard questions={questions} answers={answers} onSubmit={submit}
    onPair={(questionId, choiceId) => setAnswers(previous => {
      const next = { ...previous };
      for (const id of Object.keys(next)) if (next[id] === choiceId) delete next[id];
      next[questionId] = choiceId;
      return next;
    })} />;

  const viewProps = {
    questions, answers, headingRef: stateHeading, onSubmit: submit,
    onSelect: (questionId: string, choiceId: string) => {
      if (!attempt.lockedAnswers?.some(answer => answer.questionId === questionId)) setAnswers(previous => ({ ...previous, [questionId]: choiceId }));
    },
  };
  return <>
    <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
      <label className="flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={showTimer} onChange={(event) => setShowTimer(event.target.checked)} className="size-5 accent-indigo-600" />
        Show elapsed time
      </label>
      {active && showTimer && <QuizClock key={attempt.id} startedAt={attempt.startedAt} />}
    </div>
    {mock && active && <MockTestSoundControl player={player} />}
    {mock ? <FocusedMockTestView {...viewProps} key={attempt.id} feedback={{ enabled: showFeedback, lockedAnswers: attempt.lockedAnswers, onCheck: checkMockAnswer }} /> : <ScrollableTestView {...viewProps} title={title} missing={missing} />}
  </>;
}

export function AssessmentOptionsSkeleton({ mock = false }: { mock?: boolean }) {
  return <SkeletonFrame label="Loading assessment options" className={panel}>
    <Skeleton className="h-6 w-44" />
    <Skeleton className="mt-1 h-5 w-full" />
    <div className="mt-3 max-w-xl space-y-3">
      <div>
        <Skeleton className="h-5 w-28" />
        <Skeleton variant="rect" className="mt-1 h-[52px] w-full" />
      </div>
      <div className="flex min-h-11 items-center gap-2">
        <Skeleton className="size-5" />
        <Skeleton className="h-5 w-36" />
      </div>{mock && <div className="space-y-3">
        <Skeleton variant="rect" className="h-11 w-full" />
        <Skeleton variant="rect" className="h-[52px] w-full" />
      </div>}<Skeleton variant="rect" className="h-11 w-36" />
    </div>
  </SkeletonFrame>;
}
