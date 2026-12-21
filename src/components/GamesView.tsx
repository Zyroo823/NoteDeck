import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { sprintEligibilityMessage } from "../lib/sprint/eligibility";
import type { LibrarySetSummary } from "../types/api";

const button = "inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4041b8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500";
const panel = "overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]";
const cover = "aspect-[2.4] w-full object-cover";
type Navigate = (url: string) => void;

function GameSetPicker({ game, onNavigate }: { game: "sprint" | "match"; onNavigate: Navigate }) {
  const [sets, setSets] = useState<LibrarySetSummary[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const showLoading = useSkeletonLoading(!sets && !error);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    fetch("/api/library", { signal: controller.signal }).then(async response => {
      if (response.status === 401 || response.status === 403) throw new Error("Sign in again to see your study sets.");
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!controller.signal.aborted) setSets(data.sets);
    }).catch((reason: Error) => {
      if (!controller.signal.aborted) setError(reason.message.startsWith("Sign in") ? reason.message : "Your sets couldn’t load. Check your connection and try again.");
    });
    return () => controller.abort();
  }, [retry]);
  return <section className="max-w-2xl space-y-4">
    <button className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold" onClick={() => onNavigate("/games")}><ArrowLeft size={16} /> Games</button>
    <h1 className="text-3xl font-bold tracking-tight">Choose a set</h1>
    <p className="text-sm text-slate-600 dark:text-slate-300">{game === "sprint"
      ? "Study Sprint needs at least three playable term and definition pairs."
      : "Match needs at least three cards with distinct terms and definitions."}</p>
    {showLoading ? <GamePickerSkeleton /> : error ? <div className="space-y-3"><p role="alert">{error}</p><button className={button} onClick={() => error.startsWith("Sign in") ? window.location.reload() : (setError(""), setRetry(retry + 1))}>{error.startsWith("Sign in") ? "Sign in again" : "Try again"}</button></div>
      : !sets ? null
      : !sets.length ? <div className="space-y-3"><p>You haven’t saved a study set yet.</p><button className={button} onClick={() => onNavigate("/sets/new")}>Create a study set</button></div>
      : <ul className={panel + " skeleton-content divide-y divide-slate-200 dark:divide-slate-800"}>{sets.map(set => {
        const path = "/sets/" + encodeURIComponent(set.id);
        const problem = set.sprintEligibility?.problem;
        const reason = game === "match"
          ? set.canMatch ? null : "Needs at least three distinct term and definition pairs."
          : problem === undefined ? "Sprint eligibility is unavailable." : sprintEligibilityMessage(problem);
        const canOpenSet = game === "sprint" && problem === "long-text";
        return <li key={set.id}><button disabled={Boolean(reason) && !canOpenSet}
          onClick={() => onNavigate(canOpenSet ? path : path + "/" + game)}
          className="flex w-full items-center justify-between gap-3 p-4 text-left enabled:hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-indigo-500 dark:enabled:hover:bg-slate-800">
          <span className="min-w-0"><strong className="block break-words">{set.title}</strong><span className="mt-1 block text-sm text-slate-600 dark:text-slate-300">
          {set.cardCount} {set.cardCount === 1 ? "card" : "cards"}{reason && " · " + reason}
          </span></span>{(!reason || canOpenSet) && <ArrowRight size={18} aria-hidden="true" />}</button></li>;
      })}</ul>}
  </section>;
}

export default function GamesView({ picking, onNavigate }: { picking: "sprint" | "match" | null; onNavigate: Navigate }) {
  if (picking) return <GameSetPicker game={picking} onNavigate={onNavigate} />;
  return <div className="max-w-4xl space-y-5">
    <h1 className="text-3xl font-bold tracking-tight">Games</h1>
    <div className="grid gap-6 md:grid-cols-2">
      <section className={`${panel} flex flex-col`}>
        <img loading="lazy" src="/campus-line.webp" alt="Campus Line’s three tracks and ivory shuttle" className={cover} />
        <div className="flex flex-1 flex-col gap-3 p-5"><h2 className="text-xl font-bold">Study Sprint</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">Run the Campus Line. Switch tracks, jump hurdles and slide under gantries.</p>
          <button className={`${button} mt-auto self-start`} onClick={() => onNavigate("/games?game=sprint")}>Choose a set <ArrowRight size={16} /></button>
        </div>
      </section>
      <section className={`${panel} flex flex-col`}>
        <img loading="lazy" src="/match-gameplay.jpg" alt="Match gameplay with a selected term and its definition tiles" className={cover} />
        <div className="flex flex-1 flex-col gap-3 p-5"><h2 className="text-xl font-bold">Match</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">Pair up to six terms with their definitions.</p>
          <button className={`${button} mt-auto self-start`} onClick={() => onNavigate("/games?game=match")}>Choose a set <ArrowRight size={16} /></button>
        </div>
      </section>
    </div>
  </div>;
}


function GamePickerSkeleton() {
  return <SkeletonFrame label="Loading study sets" className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926] divide-y divide-slate-200 dark:divide-slate-800">
    {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex w-full items-center justify-between gap-3 p-4">
      <div className="min-w-0 flex-1">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="mt-1 h-5 w-1/2" />
      </div>
      <Skeleton className="size-[18px]" />
    </div>)}</SkeletonFrame>;
}
