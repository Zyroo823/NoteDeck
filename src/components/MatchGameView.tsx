import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { CircleCheck, CircleStar, Gamepad2, X } from "lucide-react";
import { COMBO_CAP, scoreMove, startingScore } from "../lib/matchScoring";
import { ConfirmDialog } from "./ConfirmDialog";
import { formatMatchTime, type MatchTile } from "../lib/matchRound";

import "./match-game.css";

type Game = { roundId: string; tiles: MatchTile[] };
const reasons = {
  ok: "", daily_cap: "Daily points limit reached. Your round still counts for practice.",
  set_limit: "No points for this set today. Try another set.", small_set: "Sets with 4 or more cards earn points.",
  too_fast: "This round finished too quickly to earn points.", expired: "This round expired.",
  invalid_moves: "The moves in this round could not be verified."
};
type Receipt = { points: number; balance: number; bestCombo: number; awardedReason: keyof typeof reasons };
export function MatchGameView({ setId, onBack }: { setId: string; onBack: () => void }) {
  const [game, setGame] = useState<Game>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const showLoading = useSkeletonLoading(!game && !error);


  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/match/rounds", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ setId }), signal: controller.signal
        });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Could not start Match.");
        const tiles = body.tiles.map(({ tileId, ...tile }: Omit<MatchTile, "id"> & { tileId: string }) => ({ ...tile, id: tileId }));
        if (!controller.signal.aborted) setGame({ roundId: body.roundId, tiles });
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : "Could not load this study set.");
      }
    }
    void load();
    return () => controller.abort();
  }, [setId, retry]);

  if (showLoading) return <MatchBoardSkeleton />;
  if (game) return <MatchRound key={game.roundId} game={game} onReplay={() => { setGame(undefined); setRetry(n => n + 1); }} onBack={onBack} />;
  return <main className="match-stage dark match-center">
    <section className="match-card">
      <h1>Match</h1><p role="status">{error || "Loading study set…"}</p>
      <div className="match-actions">
        {error && <button onClick={() => { setError(""); setRetry(n => n + 1); }}>Try again</button>}
        <button onClick={onBack}>Back to set</button>
      </div>
    </section>
  </main>;
}

function RoundTimer({ start, elapsed }: { start: number | null; elapsed: number | null }) {
  const [running, setRunning] = useState(0);
  useEffect(() => {
    if (start === null || elapsed !== null) return;
    const id = window.setInterval(() => setRunning(performance.now() - start), 100);
    return () => clearInterval(id);
  }, [start, elapsed]);
  return <span className="match-clock font-mono-nums" role="timer" aria-label="Elapsed time" aria-live="off">{formatMatchTime(elapsed ?? running)}</span>;
}

function RoundPoints({ points }: { points: number }) {
  const number = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const node = number.current!;
    const from = Number(node.textContent);
    if (from === points || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      node.textContent = String(points);
      return;
    }
    const start = performance.now();
    const bump = node.animate([{transform:"scale(1)"}, {transform:"scale(1.18)"}, {transform:"scale(1)"}], 200);
    let frame = 0;
    function tick(now: number) {
      const t = Math.min(1, (now - start) / 450);
      node.textContent = String(Math.round(from + (points - from) * t));
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); bump.cancel(); };
  }, [points]);
  return <span className="match-points" title="Round total">
    <span className="sr-only">Round total: {points} points</span>
    <CircleStar size={16} aria-hidden="true" />
    <span ref={number} aria-hidden="true" className="font-mono-nums">0</span>
  </span>;
}

function MatchRound({ game, onReplay, onBack }: { game: Game; onReplay: () => void; onBack: () => void }) {
  const { tiles, roundId } = game;
  const moves = useRef<{ a: string; b: string }[]>([]);
  const sending = useRef(false);
  const [receipt, setReceipt] = useState<Receipt>();
  const [saveError, setSaveError] = useState("");
  const [retryable, setRetryable] = useState(false);
  async function finish() {
    if (sending.current) return;
    if (moves.current.length > 60) {
      setSaveError("This round exceeded the 60-move limit for earning points.");
      return;
    }
    sending.current = true;
    setSaveError("");
    setRetryable(false);
    try {
      const response = await fetch("/api/match/rounds/" + roundId + "/finish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moves: moves.current })
      });
      const body = await response.json();
      if (!response.ok && !body.awardedReason) {
        if (response.status >= 500 || response.status === 429) throw new Error();
        setSaveError(body.error || "This round could not be saved.");
        return;
      }
      setReceipt(body);
      window.dispatchEvent(new Event("study-wallet-updated"));
    } catch {
      setSaveError("Couldn’t save your points. Try again.");
      setRetryable(true);
    } finally {
      sending.current = false;
    }
  }
  const [start, setStart] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState<number | null>(null);
  const [selected, setSelected] = useState<MatchTile | null>(null);
  const [miss, setMiss] = useState<string[]>([]);
  const [score, setScore] = useState(startingScore);
  const [lostCombo, setLostCombo] = useState(0);
  const [awards, setAwards] = useState<{ id: string; x: number; y: number; amount: number; combo: number }[]>([]);
  const shownCombo = lostCombo || score.combo;
  const [matched, setMatched] = useState<Set<string>>(() => new Set());
  const [gone, setGone] = useState<Set<string>>(() => new Set());
  const [confirmExit, setConfirmExit] = useState(false);
  const [message, setMessage] = useState(tiles.length ? "Choose a term or definition to start." : "");
  const board = useRef<HTMLDivElement>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const timers = useRef(new Set<number>());
  const total = tiles.length / 2;
  const complete = total > 0 && gone.size === total;

  useEffect(() => {
    const pending = timers.current;
    return () => { pending.forEach(id => clearTimeout(id)); pending.clear(); };
  }, []);
  function after(ms: number, action: () => void) {
    const id = window.setTimeout(() => { timers.current.delete(id); action(); }, ms);
    timers.current.add(id);
  }
  useEffect(() => {
    if (complete) resultHeading.current?.focus();
    else if (!total) back.current?.focus();
    else board.current?.querySelector("button")?.focus();
  }, [complete, total]);

  function requestExit() {
    if (start !== null && elapsed === null) setConfirmExit(true);
    else onBack();
  }
  function onKey(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape" && !confirmExit && !event.repeat) {
      event.preventDefault();
      requestExit();
    }
  }
  function pick(tile: MatchTile, button: HTMLButtonElement, keyboard: boolean) {
    if (confirmExit || elapsed !== null || miss.length || matched.has(tile.pairId) || tile.id === selected?.id) return;
    const now = performance.now();
    if (!selected) {
      if (start === null) setStart(now);
      setSelected(tile);
      setMessage(tile.kind === "term" ? "Choose its definition." : "Choose its term.");
      return;
    }
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setSelected(null);
    moves.current.push({ a: selected.id, b: tile.id });
    const nextScore = scoreMove(score, tile.pairId === selected.pairId);
    setScore(nextScore);
    if (tile.pairId !== selected.pairId) {
      setMiss([tile.id, selected.id]);
      const broke = score.combo >= 2;
      setMessage(broke ? "Not a match. Combo lost." : "Not a match.");
      if (broke) {
        setLostCombo(score.combo);
        after(reduced ? 300 : 320, () => setLostCombo(0));
      }
      after(reduced ? 300 : 400, () => setMiss([]));
      return;
    }
    const next = new Set(matched).add(tile.pairId);
    setMatched(next);
    setMessage(`Matched. ${next.size} of ${total} pairs.`);
    if (next.size === total) {
      setElapsed(now - (start ?? now));
      void finish();
    }
    const grid = board.current!;
    const buttons = Array.from(grid.querySelectorAll("button"));
    const partner = buttons.find(el => el.dataset.tile === selected.id)!;
    const a = partner.getBoundingClientRect(), b = button.getBoundingClientRect();
    const view = grid.getBoundingClientRect();
    const partnerVisible = a.top < view.bottom && a.bottom > view.top;
    const anchor = partnerVisible ? a : b;
    const award = {
      id: tile.pairId,
      amount: nextScore.points - score.points,
      combo: nextScore.combo,
      x: (anchor.left + anchor.right + b.left + b.right) / 4,
      y: Math.min(view.bottom - 24, Math.max(view.top + 24, (anchor.top + anchor.bottom + b.top + b.bottom) / 4))
    };
    setAwards(items => [...items, award]);
    after(reduced ? 700 : 1100, () => setAwards(items => items.filter(item => item.id !== award.id)));
    const dx = b.left - a.left, dy = b.top - a.top;
    const distance = Math.hypot(dx, dy) || 1;
    for (const [index, el] of [partner, button].entries()) {
      const step = (index === 0 ? 9 : -9) / distance;
      el.style.setProperty("--match-dx", `${dx * step}px`);
      el.style.setProperty("--match-dy", `${dy * step}px`);
    }
    if (keyboard && next.size < total) buttons.find(el => el !== partner && el !== button && !el.hasAttribute("aria-disabled"))?.focus();
    after(reduced ? 200 : 280, () => setGone(previous => new Set(previous).add(tile.pairId)));
  }

  return <main className="match-stage dark" aria-label="Match game" onKeyDown={onKey}>
    <header className="match-bar">
      <div className="match-heading">
        <h1><Gamepad2 aria-hidden="true" size={21} /> Match</h1>
        <span className="match-count font-mono-nums">
          <span className="sr-only">{matched.size} of {total} pairs cleared</span>
          <span aria-hidden="true">{matched.size}/{total}</span>
        </span>
      </div>
      <RoundTimer start={start} elapsed={elapsed} />
      <div className="match-tools">
        <RoundPoints points={score.points} />
        <button type="button" aria-label="Exit Match" onClick={requestExit}><X size={20} aria-hidden="true" /></button>
      </div>
    </header>
    <div className="match-track" aria-hidden="true"><div style={{ transform: `scaleX(${total ? matched.size / total : 0})` }} /></div>
    <div className="match-feedback-row">
      {shownCombo >= 2 && <span className="match-combo" key={shownCombo} data-lost={lostCombo > 0 || undefined} data-tier={Math.min(shownCombo, COMBO_CAP)}>
        Combo x{shownCombo}<span className="match-meter" aria-hidden="true">{Array.from({length:COMBO_CAP}, (_, i) => <i key={i} data-filled={i < shownCombo || undefined} />)}</span>
      </span>}
      <p className="match-message" role="status" aria-atomic="true" data-tone={message.startsWith("Not a match") ? "bad" : message.startsWith("Matched.") ? "good" : undefined}>{message}
        {message.startsWith("Matched.") && <span className="sr-only"> Round total {score.points} points. Combo {score.combo}.</span>}
      </p>
    </div>
    {awards.map(item => <div aria-hidden="true" className="match-award" key={item.id} style={{left:item.x, top:item.y}}>
      +{item.amount}{item.combo >= 2 && <small>combo x{item.combo}</small>}
    </div>)}
    {total && !complete ? <div ref={board} className="match-grid" role="group" aria-label="Matching tiles">
      {tiles.map(tile => <button type="button" className="match-tile" key={tile.id} data-tile={tile.id}
        aria-pressed={selected?.id === tile.id} aria-disabled={matched.has(tile.pairId) || undefined}
        tabIndex={matched.has(tile.pairId) ? -1 : 0} data-gone={gone.has(tile.pairId) || undefined} data-miss={miss.includes(tile.id) || undefined}
        onClick={event => pick(tile, event.currentTarget, event.detail === 0)}>
        <span className="match-label" data-long={tile.text.length >= 160 || undefined}>{tile.text}</span>
        {matched.has(tile.pairId) && <CircleCheck className="match-check" size={18} aria-hidden="true" />}
      </button>)}
    </div> : <div className="match-center"><section className="match-card">
      <h2 ref={resultHeading} tabIndex={-1}>{complete ? "Round complete" : "Add at least 3 cards to play Match"}</h2>
      {complete ? <p className="match-final-time font-mono-nums">{formatMatchTime(elapsed!)}</p> : <p>Each card needs a distinct term and definition.</p>}
      {complete && <div role="status">{receipt ? <>
        {receipt.points > 0 && <p><strong>+{receipt.points} points added to your balance</strong></p>}
        {reasons[receipt.awardedReason] && <p>{reasons[receipt.awardedReason]}</p>}
        <p>Balance {receipt.balance} · Best combo ×{receipt.bestCombo}</p>
      </> : <p>{saveError || "Saving your points…"}</p>}</div>}
      <div className="match-actions">
        {retryable && <button type="button" onClick={finish}>Retry</button>}
        {complete && <button type="button" disabled={!receipt && !saveError} className="match-primary" onClick={onReplay}>Play again</button>}
        <button type="button" ref={back} onClick={onBack}>Back to set</button>
      </div>
    </section></div>}
    <ConfirmDialog open={confirmExit} title="Leave this round?" message="Your progress in this round will be lost."
      confirmLabel="Leave round" cancelLabel="Keep playing" tone="standard" onCancel={() => setConfirmExit(false)} onConfirm={onBack} />
  </main>;
}

function MatchBoardSkeleton() {
  return <SkeletonFrame as="main" label="Loading Match" className="match-stage dark">
    <header className="match-bar">
      <div className="match-heading">
        <h1>
          <Gamepad2 aria-hidden="true" size={21} /> Match</h1>
        <Skeleton className="h-5 w-12" />
      </div>
      <Skeleton className="h-8 w-24" />
      <div className="match-tools">
        <Skeleton className="h-8 w-16" />
        <Skeleton variant="rect" className="size-11" />
      </div>
    </header>
    <div className="match-track" />
    <div className="match-feedback-row">
      <Skeleton className="h-5 w-48" />
    </div>
    <div className="match-grid">
      {Array.from({ length: 12 }, (_, index) => <div key={index} className="match-tile place-items-center">
        <Skeleton className="h-5 w-2/3" />
      </div>)}</div>
  </SkeletonFrame>;
}
