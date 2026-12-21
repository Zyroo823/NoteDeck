import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { assessmentStyles, FocusedMockTestView, AssessmentQuestionsSkeleton } from "./AssessmentViews";
import { MIN_IDENTIFICATION_TERMS, MOCK_QUESTIONS, MOCK_TEST_TYPES, MOCK_TEST_TYPE_LABELS, type MockTestType } from "@/src/lib/quizFormat";
import { GROUP_MOCK_BONUSES, GROUP_MOCK_MAX_MINUTES, GROUP_MOCK_MIN_PLAYERS, type GroupMockAction, type GroupMockView } from "@/src/types/groupMock";
import type { LibrarySetSummary } from "@/src/types/api";
import { ProfileAvatar } from "./ProfileAvatar";

const { panel, muted, primary } = assessmentStyles;
const secondary = "min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-slate-800";
const field = "block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 text-sm dark:border-slate-700 dark:bg-[#0B0E17]";

async function groupRequest<T>(url: string, signal: AbortSignal, payload?: unknown) {
  const res = await fetch(url, {
    signal,
    ...(payload === undefined ? {} : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null) as { error?: string } | null;
    throw new Error(data?.error ?? "Could not reach the group Mock Test. Try again.");
  }
  return res.json() as Promise<T>;
}

function failure(error: unknown) {
  return error instanceof Error ? error.message : "Could not reach the group Mock Test. Try again.";
}

function GroupMockSetup({ create, cancel, busy }: {
  create: (action: Extract<GroupMockAction, { action: "create" }>) => void;
  cancel: () => void;
  busy: boolean;
}) {
  const [sets, setSets] = useState<LibrarySetSummary[]>();
  const [setupRetry, setSetupRetry] = useState(0);
  const [error, setError] = useState("");
  const [setId, setSetId] = useState("");
  const [type, setType] = useState<MockTestType>("mixed");
  const [minutes, setMinutes] = useState("45");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void groupRequest<{ sets: LibrarySetSummary[] }>("/api/library", signal)
      .then(({ sets }) => { if (!signal.aborted) setSets(sets.filter(set => set.canMockTest)); })
      .catch((error: unknown) => { if (!signal.aborted) setError(failure(error)); });
    return () => controller.abort();
  }, [setupRetry]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (setId && !busy) create({ action: "create", setId, mockTestType: type, minutes: Number(minutes) });
  }

  return <form className="space-y-3" onSubmit={submit}>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error} <button type="button" className="font-semibold underline" onClick={() => { setError(""); setSetupRetry(n => n + 1); }}>Try again</button></p>}
    {sets?.length === 0 && <p className={`text-sm ${muted}`}>Add a study set with flashcards or notes before opening a lobby.</p>}
    <label className="block text-sm font-medium">Study set
      <select className={`mt-1 ${field}`} value={setId} onChange={event => setSetId(event.target.value)} disabled={busy} required>
        <option value="" disabled>{sets || error ? "Choose a set" : "Loading study sets…"}</option>
        {sets?.map(set => <option value={set.id} key={set.id}>{set.title}</option>)}
      </select>
    </label>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block text-sm font-medium">Question type
        <select className={`mt-1 ${field}`} value={type} onChange={event => setType(event.target.value as MockTestType)} disabled={busy}>
          {MOCK_TEST_TYPES.map(option => <option key={option} value={option}>{MOCK_TEST_TYPE_LABELS[option]}</option>)}
        </select>
      </label>
      <label className="block text-sm font-medium">Time limit in minutes
        <input className={`mt-1 ${field}`} type="number" min="1" max={GROUP_MOCK_MAX_MINUTES} value={minutes}
          onChange={event => setMinutes(event.target.value)} disabled={busy} required />
      </label>
    </div>
    {type === "identification" && <p className={`text-sm ${muted}`}>All Identification needs {MIN_IDENTIFICATION_TERMS} distinct flashcard terms with definitions.</p>}
    <div className="flex flex-wrap gap-2">
      <button type="submit" disabled={!setId || busy} className={primary}>{busy ? "Preparing quiz…" : "Open lobby"}</button>
      <button type="button" disabled={busy} onClick={cancel} className={secondary}>Back</button>
    </div>
  </form>;
}

function clockText(milliseconds: number) {
  const seconds = Math.ceil(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function resultTime(milliseconds: number) {
  const seconds = Math.floor(milliseconds / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.${String(milliseconds % 1000).padStart(3, "0")}`;
}

function RoundClock({ remainingMs }: { remainingMs: number }) {
  const [remaining, setRemaining] = useState(remainingMs);
  useEffect(() => {
    const deadline = performance.now() + remainingMs;
    const tick = () => setRemaining(Math.max(0, deadline - performance.now()));
    tick();
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [remainingMs]);
  return <span role="timer" aria-label="Time remaining" className="shrink-0 font-mono-nums text-sm font-semibold">{clockText(remaining)} left</span>;
}

function GroupMockPlay({ url, roundId, act, busy }: {
  url: string; roundId: string; act: (action: GroupMockAction) => void; busy: boolean;
}) {
  const [questions, setQuestions] = useState<GroupMockView["questions"]>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const showQuestionsLoading = useSkeletonLoading(!questions && !error);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void groupRequest<{ round: GroupMockView | null }>(`${url}?questions=1`, signal)
      .then(({ round }) => {
        if (signal.aborted) return;
        if (round?.id !== roundId || !round.questions?.length) { setError("Questions are no longer available. Try again."); return; }
        if (round.questions) {
          setQuestions(round.questions);
          setError("");
        }
      })
      .catch((error: unknown) => { if (!signal.aborted) setError(failure(error)); });
    return () => controller.abort();
  }, [url, roundId, retry]);

  if (showQuestionsLoading) return <AssessmentQuestionsSkeleton />;
  if (!questions) return error ? <div role="alert" className="text-sm">
    <p>{error}</p>
    <button type="button" className={secondary} onClick={() => { setError(""); setRetry(value => value + 1); }}>Retry loading questions</button>
  </div> : null;

  return <div className="space-y-3">
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    <FocusedMockTestView questions={questions} answers={answers} headingRef={heading} submitting={busy}
    instructions="Choose one answer per question and submit before time runs out."
    onSelect={(questionId, choiceId) => setAnswers(current => ({ ...current, [questionId]: choiceId }))}
    onSubmit={() => {
      if (Object.keys(answers).length < questions.length) {
        setError("Answer every question before submitting.");
        return;
      }
      setError("");
      act({ action: "submit", roundId, answers: questions.map(({ id }) => ({ questionId: id, choiceId: answers[id] })) });
    }} />
  </div>;
}

export function GroupMockPanel({ url, isOwner, active }: { url: string; isOwner: boolean; active: boolean }) {
  const [round, setRound] = useState<GroupMockView | null>();
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [pollRetry, setPollRetry] = useState(0);
  const showRoundLoading = useSkeletonLoading(active && round === undefined && !pollError);
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);
  const activeMutation = useRef<AbortController | null>(null);
  const pollRevision = useRef(0);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const { signal } = controller;
    let fetching = false;
    async function refresh() {
      if (activeMutation.current || fetching || document.hidden) return;
      const revision = pollRevision.current;
      fetching = true;
      try {
        const body = await groupRequest<{ round: GroupMockView | null }>(url, signal);
        if (!signal.aborted && revision === pollRevision.current) {
          setRound(body.round);
          setPollError("");
        }
      } catch (error) {
        if (!signal.aborted && revision === pollRevision.current) setPollError(failure(error));
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 3000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [url, active, pollRetry]);

  useEffect(() => () => activeMutation.current?.abort(), [url]);

  useEffect(() => {
    if (round?.status === "closed") window.dispatchEvent(new Event("study-wallet-updated"));
  }, [round?.id, round?.status]);

  const act = useCallback(async (action: GroupMockAction) => {
    if (activeMutation.current) return;
    const controller = new AbortController();
    activeMutation.current = controller;
    pollRevision.current++;
    setBusy(true);
    setError("");
    const { signal } = controller;
    try {
      const timeout = action.action === "create" ? 240_000 : 20_000;
      const body = await groupRequest<{ round: GroupMockView | null }>(url, AbortSignal.any([signal, AbortSignal.timeout(timeout)]), action);
      if (!signal.aborted) {
        setRound(body.round);
        setPollError("");
        setSetup(false);
      }
    } catch (error) {
      if (!signal.aborted) setError(failure(error));
    } finally {
      activeMutation.current = null;
      if (!signal.aborted) setBusy(false);
    }
  }, [url]);

  return <section aria-label="Group Mock Test" className={`${panel} space-y-4`}>
    <h2 className="text-lg font-semibold">Group Mock Test</h2>
    {!showRoundLoading && (error || pollError) && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error || pollError} {pollError && <button type="button" className="font-semibold underline" onClick={() => { setPollError(""); setPollRetry(n => n + 1); }}>Try again</button>}</p>}
    {showRoundLoading && <GroupRoundSkeleton isOwner={isOwner} />}
    {!showRoundLoading && (setup && (!round || round.status === "closed") ? <GroupMockSetup create={act} cancel={() => setSetup(false)} busy={busy} /> : <>
      {round === null && <p className={`text-sm ${muted}`}>{isOwner ? "Open a lobby to invite members to a timed quiz." : "The group owner can open a lobby for everyone to join."}</p>}
      {round && <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="break-words font-semibold">{round.setTitle}</h3>
            <p className={`text-sm ${muted}`}>{MOCK_TEST_TYPE_LABELS[round.mockTestType]} · {MOCK_QUESTIONS} questions · {round.minutes} min</p>
          </div>
          {round.status === "running" && <RoundClock remainingMs={round.remainingMs} />}
        </div>
        {round.status === "lobby" && <>
          <p role="status" className={`text-sm ${muted}`}>{round.participantCount} joined. At least {GROUP_MOCK_MIN_PLAYERS} members must join before starting.</p>
          <p className={`text-sm ${muted}`}>The top three earn up to {GROUP_MOCK_BONUSES.join(", ")} bonus Study Points.</p>
          <div className="flex flex-wrap gap-2">
            {round.joined ? <p className="self-center text-sm font-semibold">You joined</p> :
              <button className={primary} type="button" disabled={busy} onClick={() => void act({ action: "join", roundId: round.id })}>Join round</button>}
            {isOwner && <>
              <button className={primary} type="button" disabled={busy || round.participantCount < GROUP_MOCK_MIN_PLAYERS} onClick={() => void act({ action: "start", roundId: round.id })}>Start round</button>
              <button className={secondary} type="button" disabled={busy} onClick={() => void act({ action: "cancel", roundId: round.id })}>Cancel lobby</button>
            </>}
          </div>
        </>}
        {round.status === "running" && <>
          <p role="status" className={`text-sm ${muted}`}>{round.submissionCount} of {round.participantCount} submitted.</p>
          {round.joined && !round.submitted ? <GroupMockPlay key={round.id} roundId={round.id} url={url} act={act} busy={busy} /> :
            <p className={`text-sm ${muted}`}>{round.submitted ? "Answers submitted. The leaderboard opens when the round ends." : "This round has started. The leaderboard opens when the round ends."}</p>}
        </>}
        {round.status === "closed" && <>
          <h3 className="font-semibold">Leaderboard</h3>
          {round.leaderboard?.length ? <div className="overflow-x-auto">
            <table aria-label="Group Mock Test results" className="w-full text-left text-sm">
              <thead><tr className={muted}>
                <th scope="col" className="p-2">Rank</th><th scope="col" className="p-2">Member</th><th scope="col" className="p-2">Score</th>
                <th scope="col" className="p-2">Time</th><th scope="col" className="p-2">Bonus</th>
              </tr></thead>
              <tbody>{round.leaderboard.map(entry => <tr key={entry.userId} className="border-t border-slate-200 dark:border-slate-800">
                <td className="p-2">{entry.rank}</td><th scope="row" className="p-2 font-medium"><div className="flex items-center gap-2"><ProfileAvatar {...entry} className="size-8 text-xs" /><span>{entry.name}</span></div></th>
                <td className="whitespace-nowrap p-2">{entry.score} / {MOCK_QUESTIONS}</td><td className="p-2">{resultTime(entry.elapsedMs)}</td>
                <td className="whitespace-nowrap p-2">+{entry.bonus} pts</td>
              </tr>)}</tbody>
            </table>
          </div> : <p className={`text-sm ${muted}`}>The round ended without any submissions.</p>}
        </>}
      </>}
      {isOwner && (round === null || round?.status === "closed") &&
        <button className={primary} type="button" onClick={() => { setError(""); setSetup(true); }}>{round ? "Set up another round" : "Set up a round"}</button>}
    </>)}
  </section>;
}

function GroupRoundSkeleton({ isOwner }: { isOwner: boolean }) {
  return <SkeletonFrame label="Loading group Mock Test" className="space-y-4"><div className="space-y-1"><Skeleton className="h-5 w-3/4" />{!isOwner && <Skeleton className="h-5 w-1/2 sm:hidden" />}</div>{isOwner && <Skeleton variant="rect" className="h-11 w-36" />}</SkeletonFrame>;
}
