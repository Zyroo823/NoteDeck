import { Skeleton, SkeletonFrame, useSkeletonLoading } from "../Skeleton";
import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { ArrowLeft, ArrowRight, Flag, Pause, Play } from "lucide-react";
import { ConfirmDialog } from "../ConfirmDialog";
import type { StudySetDetail } from "../../types/api";
import { prepareSprintSet, sprintEligibilityMessage, type SprintEligibility } from "../../lib/sprint/eligibility";
import type { ObstacleKind } from "../../lib/sprint/physics";
import { startSprint, type SprintRun } from "../../lib/sprint/run";
import { issuedQuestions } from "../../lib/sprint/questions";
import type { IssuedSprintRound } from "../../types/sprint";
import { SprintPoints } from "./SprintPoints";
import { SprintCourse, type RunPhase } from "./SprintCourse";
import "./sprint.css";

type Phase = RunPhase | "loading" | "ready" | "error";
type Confirmation = "exit" | "restart" | "history" | null;
const crashLabels: Record<ObstacleKind, string> = {
  hurdle: "You hit a hurdle.", gantry: "You hit an overhead gantry.",
  shuttle: "You ran into a shuttle train.", cart: "You ran into a freight cart.",
};
const picker = "/games?game=sprint";

interface StageProps {
  setPath: string;
  onNavigate: (path: string) => void;
  guardHistory: RefObject<((event: PopStateEvent) => boolean) | null>;
}

export default function SprintStage({ setPath, onNavigate, guardHistory }: StageProps) {
  const [phase, setPhase] = useState<Phase>("loading");
  const showLoading = useSkeletonLoading(phase === "loading");
  const [deck, setDeck] = useState<{ title: string; signature: string; eligibility: SprintEligibility } | null>(null);
  const [message, setMessage] = useState("");
  const [signIn, setSignIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [round, setRound] = useState<{ issued: IssuedSprintRound; initial: SprintRun } | null>(null);
  const [count, setCount] = useState(3);
  const [taps, setTaps] = useState(false);
  const [result, setResult] = useState<SprintRun | null>(null);
  const [confirm, setConfirm] = useState<Confirmation>(null);
  const request = useRef<AbortController | null>(null);
  const menuTitle = useRef<HTMLHeadingElement>(null);
  const navDelta = useRef(0);
  const allowPop = useRef(false);
  const active = phase === "running" || phase === "countdown" || phase === "paused";

  async function loadSet(start: boolean) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setMessage("");
    setSignIn(false);
    try {
      const response = await fetch("/api/sets/" + setPath, { signal: controller.signal, cache: "no-store" });
      if (response.status === 401 || response.status === 403) {
        setSignIn(true);
        throw new Error("Your session can’t open this set. Sign in again or choose another set.");
      }
      if (response.status === 404) throw new Error("This set is no longer available to you.");
      if (!response.ok) throw new Error("Your set couldn’t load. Check your connection and try again.");
      const data: StudySetDetail = await response.json();
      if (controller.signal.aborted) return;
      const studySet = prepareSprintSet(data.cards);
      const next = { title: data.set.title, signature: JSON.stringify([data.set.title, data.cards.map(c => [c.id, c.term, c.definition])]),
        eligibility: studySet.eligibility };
      const changed = deck && deck.signature !== next.signature;
      setDeck(next);
      if (!start || changed || next.eligibility.problem) {
        setPhase("ready");
        if (changed) setMessage("This set changed. Review it before starting a new run.");
      } else {
        const startResponse = await fetch("/api/sprint/rounds", { method: "POST", signal: controller.signal,
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ setId: data.set.id, updatedAt: data.set.updatedAt }) });
        const payload = await startResponse.json();
        if (!startResponse.ok) {
          setSignIn(startResponse.status === 401 || startResponse.status === 403);
          throw new Error(payload.error ?? "Your round couldn’t start. Try again.");
        }
        if (controller.signal.aborted) return;
        const issued: IssuedSprintRound = payload;
        const questionAt = issuedQuestions(issued, studySet);
        const initial = startSprint(issued.seed, i => questionAt(i).readSeconds, "study", questionAt);
        setRound({ issued, initial });
        setResult(null);
        setCount(3);
        setPhase(document.hidden || !document.hasFocus() ? "paused" : "countdown");
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase("error");
      setMessage(error instanceof TypeError ? "Your set couldn’t load. Check your connection and try again." :
        error instanceof Error ? error.message : "Your set couldn’t load.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  useEffect(() => {
    void loadSet(false);
    return () => request.current?.abort();
  }, [setPath]);

  const pause = useCallback(() => setPhase(p => p === "running" || p === "countdown" ? "paused" : p), []);
  const crash = useCallback((run: SprintRun) => {
    setResult(run);
    setPhase("crashed");
  }, []);
  useEffect(() => {
    const hidden = () => { if (document.hidden) pause(); };
    window.addEventListener("blur", pause);
    window.addEventListener("pagehide", pause);
    document.addEventListener("freeze", pause);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("blur", pause);
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("freeze", pause);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [pause]);
  useEffect(() => {
    if (phase !== "countdown") return;
    const timer = window.setTimeout(() => {
      if (document.hidden || !document.hasFocus()) pause();
      else if (count > 1) setCount(count - 1);
      else setPhase("running");
    }, 1000);
    return () => clearTimeout(timer);
  }, [phase, count, pause]);

  useEffect(() => {
    if (!active) return;
    const originIndex = history.state?.navIndex ?? 0;
    function beforeUnload(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = ""; }
    function back(event: PopStateEvent) {
      if (allowPop.current) return false;
      const delta = (event.state?.navIndex ?? 0) - originIndex;
      if (!delta) return false;
      navDelta.current = delta;
      history.go(-delta);
      pause();
      setConfirm("history");
      return true;
    }
    window.addEventListener("beforeunload", beforeUnload);
    guardHistory.current = back;
    return () => { window.removeEventListener("beforeunload", beforeUnload); guardHistory.current = null; };
  }, [active, pause, guardHistory]);

  useEffect(() => { menuTitle.current?.focus({ preventScroll: true }); }, [phase]);

  function accept() {
    setConfirm(null);
    if (confirm === "restart") void loadSet(true);
    else if (confirm === "history") { allowPop.current = true; history.go(navDelta.current); }
    else onNavigate("/games");
  }
  const countdown = phase === "countdown";
  const playingScreen = active || phase === "crashed";
  const crashReason = result?.runner.crash ? crashLabels[result.runner.crash] : "";
  const misses = result?.answers.filter(answer => !answer.correct);
  const eligibilityReason = deck && sprintEligibilityMessage(deck.eligibility.problem);
  const status = countdown ? "Starting in " + count : phase === "running" ? "Run started." : phase === "paused" ? "Run paused."
    : phase === "crashed" ? "Run ended. " + crashReason : phase === "ready" ? "Ready to run." : phase === "loading" ? "Loading study set…" : "";

  return <main className="sprint-stage" aria-label="Study Sprint">
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{status}</p>
    {playingScreen && round ? <>
      <SprintCourse key={round.issued.roundId} initialRun={round.initial} phase={phase as RunPhase} onPause={pause} onCrash={crash} tapControls={taps} />
      {countdown && <div className="sprint-count" aria-hidden="true"><span>{count}</span></div>}
      {(phase === "paused" || phase === "crashed") && <div className="sprint-scrim"><section className={phase === "crashed" ? "sprint-menu sprint-review" : "sprint-menu"}>
        {phase === "paused" ? <Pause className="sprint-symbol" /> : <Flag className="sprint-symbol" />}
        <h1 ref={menuTitle} tabIndex={-1}>{phase === "paused" ? "Run paused" : "Run ended"}</h1>
        <p>{phase === "paused" ? deck?.title : crashReason}</p>
        {phase === "crashed" && result && <dl className="sprint-stats">
          <div><dt>Distance</dt><dd>{Math.floor(result.runner.distance)} m</dd></div>
          <div><dt>Correct</dt><dd>{result.correct} / {result.answers.length}</dd></div>
        </dl>}
        {phase === "crashed" && result?.answers.length === 0 && <p>You didn’t reach a study gate this run.</p>}
        {phase === "crashed" && result && <SprintPoints key={round.issued.roundId} round={round.issued} result={result} />}
        <div className="sprint-actions">
          {phase === "paused" ? <>
            <button className="sprint-primary" disabled={busy} onClick={() => { setCount(1); setPhase("countdown"); }}><Play size={17} /> Resume</button>
            <button disabled={busy} onClick={() => setConfirm("restart")}>Restart run</button>
            <button disabled={busy} onClick={() => setConfirm("exit")}>Exit to Games</button>
          </> : <>
            <button className="sprint-primary" disabled={busy} onClick={() => void loadSet(true)}>Play again <ArrowRight size={17} /></button>
            <button onClick={() => onNavigate(picker)}>Choose a set</button>
            <button onClick={() => onNavigate("/games")}>Exit to Games</button>
          </>}
        </div>
        {phase === "crashed" && !!misses?.length && <section className="sprint-misses" aria-labelledby="sprint-misses-title">
          <h2 id="sprint-misses-title">Missed questions</h2>
          <ol>{misses.map(({ gateIndex, question, lane }) => <li key={gateIndex}>
            <strong>{question.prompt}</strong>
            <dl>
              <div><dt>Your answer</dt><dd>{question.choices[lane + 1]}</dd></div>
              <div><dt>Correct answer</dt><dd>{question.choices[question.correctLane + 1]}</dd></div>
            </dl>
          </li>)}</ol>
        </section>}
      </section></div>}
    </> : <div className="sprint-lobby">
      <div className="sprint-ready">
        <button onClick={() => onNavigate("/games")} className="sprint-back"><ArrowLeft size={17} /> Games</button>
        <section className="sprint-ticket">
          <div className="sprint-preview"><img loading="lazy" src="/campus-line.webp" alt="The three campus tracks with a hurdle and shuttle ahead" /></div>
          <div className="sprint-copy">
            <div className="sprint-line"><i aria-hidden="true" /> Campus Line</div>
            <h1 ref={menuTitle} tabIndex={-1}>Study Sprint</h1>
            {showLoading ? <SprintTicketSkeleton /> : phase === "error" ? <>
              <p role="alert">{message}</p><div className="sprint-actions"><button className="sprint-primary" onClick={() => signIn ? window.location.reload() : void loadSet(false)} disabled={busy}>{signIn ? "Sign in again" : "Try again"}</button><button onClick={() => onNavigate(picker)}>Choose a set</button></div>
            </> : deck && <>
              <p className="sprint-set">{deck.title}</p>
              {message && <p role="status">{message}</p>}
              {eligibilityReason ? <p>{eligibilityReason}</p>
                : <><p>Swipe to dodge obstacles. Run through the lane with the correct answer at each study gate.</p>
                  <p className="sprint-keys">Keyboard · Arrow keys or WASD. Esc to pause.</p>
                  <label className="sprint-option"><input type="checkbox" checked={taps} onChange={e => setTaps(e.target.checked)} /> Show tap controls during play</label>
                </>}
              <div className="sprint-actions">
                {!eligibilityReason && <button className="sprint-primary" disabled={busy} onClick={() => void loadSet(true)}>{busy ? "Checking set…" : "Start run"} <ArrowRight size={17} /></button>}
                {deck.eligibility.problem === "long-text" && <button className="sprint-primary" onClick={() => onNavigate("/sets/" + setPath)}>Open Flashcards <ArrowRight size={17} /></button>}
                <button disabled={busy} onClick={() => onNavigate(picker)}>Change set</button>
              </div>
            </>}
          </div>
        </section>
      </div>
    </div>}
    <ConfirmDialog open={confirm !== null} title={confirm === "restart" ? "Restart this run?" : "Leave this run?"}
      message="Your current run and answers will be lost." confirmLabel={confirm === "restart" ? "Restart run" : "Leave run"}
      cancelLabel="Keep run" tone="standard" onConfirm={accept} onCancel={() => setConfirm(null)} />
  </main>;
}

function SprintTicketSkeleton() {
  return <SkeletonFrame label="Loading study set">
    <p className="sprint-set"><Skeleton className="h-[1.45rem] w-2/3" /></p>
    <p>Swipe to dodge obstacles. Run through the lane with the correct answer at each study gate.</p>
    <p className="sprint-keys">Keyboard · Arrow keys or WASD. Esc to pause.</p>
    <label className="sprint-option"><Skeleton className="size-[17px]" /> Show tap controls during play</label>
    <div className="sprint-actions">
      <button className="sprint-primary" disabled>Start run <ArrowRight size={17} /></button><button disabled>Change set</button>
    </div>
  </SkeletonFrame>;
}
