import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Star, Trophy } from "lucide-react";
import { materialKinds, materialLabels, type LeaderboardPage, type LeaderboardPeriod, type LeaderboardType } from "../types/discovery";
import { publicText } from "../lib/publicText";
import { ProfileAvatar } from "./ProfileAvatar";
import { LikeButton, likeChangedEvent } from "./LikeButton";
import { publicPath } from "./LibrarySearch";

const tabs: { value: LeaderboardType; label: string }[] = [
  { value: "all", label: "All" }, ...materialKinds.map(value => ({ value, label: materialLabels[value] })), { value: "creators", label: "Top creators" },
];
const periods = [{ value: "week", label: "This week" }, { value: "month", label: "This month" }, { value: "all", label: "All time" }] as const;
const rankStyle = [
  "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300",
  "bg-slate-200 text-slate-700 dark:bg-slate-400/20 dark:text-slate-200",
  "bg-orange-100 text-orange-800 dark:bg-orange-400/15 dark:text-orange-300",
];
const rankRow = "flex min-h-20 items-center gap-3 px-3 py-3 sm:px-5";
const pageSize = 20;

export function LeaderboardView({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [type, setType] = useState<LeaderboardType>("all");
  const [period, setPeriod] = useState<LeaderboardPeriod>("all");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<LeaderboardPage>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const showLoading = useSkeletonLoading(!page && (loading || !error));
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const reload = () => setRefresh(value => value + 1);
    window.addEventListener(likeChangedEvent, reload);
    return () => window.removeEventListener(likeChangedEvent, reload);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const params = new URLSearchParams({ type, period, limit: String(pageSize), offset: String(offset) });
    fetch(`/api/discovery/leaderboard?${params}`, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error();
      const next = await response.json() as LeaderboardPage;
      if (!controller.signal.aborted) {
        if (offset > 0 && offset >= next.total) setOffset(Math.max(0, Math.floor((next.total - 1) / pageSize) * pageSize));
        else setPage(next);
      }
    }).catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [type, period, offset, refresh]);

  const selectType = (next: LeaderboardType) => { if (next !== type) { setType(next); setOffset(0); setPage(undefined); } };
  const selectPeriod = (next: LeaderboardPeriod) => { if (next !== period) { setPeriod(next); setOffset(0); setPage(undefined); } };
  const changePage = (next: number) => { setOffset(next); setPage(undefined); };
  return <section className="mx-auto max-w-5xl space-y-5">
    <header className="space-y-1.5">
      <h1 className="flex items-center gap-2.5 text-2xl font-bold"><Trophy aria-hidden="true" className="size-6 text-[#5B6CFA]" /> Leaderboard</h1>
      <p className="text-sm text-slate-600 dark:text-slate-400">Discover the most liked study material from the NoteDeck community.</p>
    </header>
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
      <div role="group" aria-label="Rank by" className="flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1 dark:bg-[#1C2336]">
        {tabs.map(tab => <button key={tab.value} type="button" aria-pressed={type === tab.value} onClick={() => selectType(tab.value)}
          className={`min-h-11 rounded-lg px-3 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-indigo-500 ${type === tab.value ? "bg-white text-indigo-700 shadow-sm dark:bg-[#141926] dark:text-indigo-300" : "text-slate-600 hover:bg-white/70 dark:text-slate-300 dark:hover:bg-white/5"}`}>{tab.label}</button>)}
      </div>
      <label className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-300">
        Period <select value={period} onChange={event => selectPeriod(event.target.value as LeaderboardPeriod)}
          className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-800 focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100">
          {periods.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
    </div>
    <div aria-busy={loading} className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]">
      <div className="flex items-center gap-3 border-b border-slate-200 px-3 py-3 text-xs font-semibold text-slate-500 sm:px-5 dark:border-slate-800 dark:text-slate-400">
        <span className="w-10 shrink-0 text-center">Rank</span><span className="min-w-0 flex-1">{type === "creators" ? "Creator" : "Study material"}</span>
        {period !== "all" && type !== "creators" && <span className="hidden w-20 shrink-0 text-right sm:block">Period likes</span>}
        <span className="w-16 shrink-0 text-center">{period !== "all" && type !== "creators" ? "Total likes" : "Likes"}</span>
      </div>
      {showLoading ? <LeaderboardSkeleton period={period} type={type} /> : error ? <div className="px-4 py-12 text-center"><p role="alert" className="text-sm text-red-700 dark:text-red-300">Could not load the leaderboard.</p>
        <button type="button" onClick={() => setRefresh(value => value + 1)} className="mt-2 min-h-11 font-semibold text-indigo-700 dark:text-indigo-300">Try again</button></div>

          : !page?.results.length ? <div className="flex flex-col items-center gap-2 px-5 py-14 text-center"><Star aria-hidden="true" className="size-8 text-slate-400" /><h2 className="font-semibold">No likes yet</h2><p className="max-w-sm text-sm text-slate-600 dark:text-slate-400">Public study material with likes will appear here. Try another period or category.</p><button type="button" onClick={() => selectPeriod("all")} className="min-h-11 font-semibold text-sm text-indigo-700 dark:text-indigo-300">View all time</button></div>
            : <ol start={offset + 1} className="skeleton-content divide-y divide-slate-200 dark:divide-slate-800">
              {page.results.map(row => {
                const material = "kind" in row ? row : undefined;
                return <li key={material ? `${material.kind}:${material.id}` : row.owner.id} className={rankRow}>
                  <span aria-label={`Rank ${row.rank}`} className={`grid size-10 shrink-0 place-items-center rounded-lg text-sm font-bold tabular-nums ${rankStyle[row.rank - 1] ?? "text-slate-500 dark:text-slate-400"}`}>{row.rank}</span>
                  <button type="button" onClick={() => onNavigate(material ? publicPath(material.kind, material.id) : publicPath("users", row.owner.id))}
                    className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:ring-2 focus-visible:ring-indigo-500 sm:gap-3">
                    <ProfileAvatar {...row.owner} name={publicText(row.owner.name)} className="size-9 text-sm sm:size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 wrap-anywhere font-semibold hover:underline">{publicText(material?.title ?? row.owner.name)}</span>
                      <span className="block truncate text-xs text-slate-600 dark:text-slate-400">{material ? `${publicText(row.owner.name)} · ${materialLabels[material.kind]}` : "materialCount" in row ? `${row.materialCount} liked ${row.materialCount === 1 ? "set" : "sets"}` : ""}</span>
                      {material && period !== "all" && <span className="block text-xs text-slate-500 sm:hidden dark:text-slate-400">{row.periodLikes} period likes</span>}
                    </span>
                  </button>
                  {material ? <>
                    {period !== "all" && <span className="hidden w-20 shrink-0 text-right text-sm font-semibold tabular-nums sm:block">{row.periodLikes}</span>}
                    <LikeButton id={material.id} kind={material.kind} state={material} />
                  </> : <span className="flex w-16 shrink-0 items-center justify-center gap-1.5 font-semibold tabular-nums"><Star aria-hidden="true" className="size-4 text-slate-500" />{row.periodLikes}</span>}
                </li>;
              })}
            </ol>}
    </div>
    {page && page.total > pageSize && <nav aria-label="Leaderboard pagination" className="flex items-center justify-between gap-3">
      <span className="text-sm text-slate-600 dark:text-slate-400">Showing {offset + 1}–{Math.min(offset + pageSize, page.total)} of {page.total}</span>
      <div className="flex items-center gap-2">
        <button type="button" disabled={!offset || loading} onClick={() => changePage(Math.max(0, offset - pageSize))} className="grid size-10 place-items-center rounded-xl border border-slate-200 disabled:opacity-40 dark:border-slate-700" aria-label="Previous page"><ChevronLeft className="size-5" /></button>
        <button type="button" disabled={offset + pageSize >= page.total || loading} onClick={() => changePage(offset + pageSize)} className="grid size-10 place-items-center rounded-xl border border-slate-200 disabled:opacity-40 dark:border-slate-700" aria-label="Next page"><ChevronRight className="size-5" /></button>
      </div>
    </nav>}
  </section>;
}

function LeaderboardSkeleton({ period, type }: { period: LeaderboardPeriod; type: LeaderboardType }) {
  return <SkeletonFrame label="Loading leaderboard" className="divide-y divide-slate-200 dark:divide-slate-800">
    {Array.from({ length: 6 }, (_, index) => <div key={index} className={rankRow}>
      <Skeleton variant="rect" className="size-10" />
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
        <Skeleton variant="circle" className="size-9 sm:size-10" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>{period !== "all" && type !== "creators" && <Skeleton className="hidden h-5 w-20 sm:block" />}<Skeleton variant="rect" className="h-10 w-14" />
    </div>)}</SkeletonFrame>;
}
