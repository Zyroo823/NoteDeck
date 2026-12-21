import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState, type FormEvent } from "react";
import { ExternalLink, Play, Search, Youtube } from "lucide-react";
import type { LearningVideoResults } from "../types/api";

const durationLabel = (duration: string) => {
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(duration);
  if (!match) return "";
  const [, hours, minutes, seconds] = match;
  return `${hours ? `${hours}:` : ""}${hours ? (minutes ?? "0").padStart(2, "0") : minutes ?? "0"}:${(seconds ?? "0").padStart(2, "0")}`;
};

export function LearningVideos({ setId, topic }: { setId: string; topic: string }) {
  const [query, setQuery] = useState(topic.slice(0, 150));
  const [available, setAvailable] = useState(false);
  const [result, setResult] = useState<LearningVideoResults | null>(null);
  const [loading, setLoading] = useState(true);
  const showLoading = useSkeletonLoading(loading);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [failedAction, setFailedAction] = useState<"load" | "search" | "clear">("load");
  const [playing, setPlaying] = useState<string | null>(null);
  const endpoint = `/api/sets/${encodeURIComponent(setId)}/videos`;
  const searchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setFailedAction("load");
    fetch(endpoint, { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json() as { available: boolean; result: LearningVideoResults | null };
      setAvailable(data.available);
      setResult(data.result);
      if (data.result) setQuery(data.result.query);
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load recommendations."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [endpoint, retry]);

  async function search(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setFailedAction("search");
    setLoading(true);
    setError("");
    setPlaying(null);
    try {
      const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query: query.trim() }) });
      const data = await response.json() as { result?: LearningVideoResults; error?: string };
      if (!response.ok || !data.result) throw new Error(data.error ?? "Could not find videos.");
      setResult(data.result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not find videos."); }
    finally { setLoading(false); }
  }

  async function clear() {
    setFailedAction("clear");
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, { method: "DELETE" });
      if (!response.ok) throw new Error("Could not clear recommendations.");
      setResult(null);
      setPlaying(null);
    } catch { setError("Could not clear recommendations."); }
    finally { setLoading(false); }
  }

  return (
    <section aria-labelledby="learning-videos-heading" className="@container min-w-0 space-y-4">
      <div className="space-y-1">
        <h2 id="learning-videos-heading" className="flex items-center gap-2 text-lg font-bold"><Youtube aria-hidden="true" className="size-5 shrink-0 text-red-600 dark:text-red-400" /> Learning videos</h2>
        <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">Find YouTube videos related to this study set. Review the topic before searching.</p>
      </div>
      <form onSubmit={search} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141926]">
        <label htmlFor="video-topic" className="mb-2 block text-sm font-semibold">Topic</label>
        <div className="flex flex-col gap-2 @min-[30rem]:flex-row">
          <input id="video-topic" value={query} onChange={event => setQuery(event.target.value)} maxLength={150}
            className="min-h-12 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-base dark:border-slate-700 dark:bg-[#0B0E17]" />
          {showLoading ? <SkeletonFrame label="Loading video search"><Skeleton variant="rect" className="h-12 w-full @min-[30rem]:w-32" /></SkeletonFrame> : available ? <button type="submit" disabled={loading || query.trim().length < 2}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-60"><Search size={17} aria-hidden="true" /> {loading ? "Loading…" : "Find videos"}</button> : null}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">The search topic is sent to YouTube. Use a topic without personal information.</p>
        <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-slate-600 dark:text-slate-400">
          <a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer" className="underline">YouTube Terms</a>
          <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer" className="underline">Google Privacy</a>
        </p>
        {query.trim().length >= 2 && <a href={searchUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300"><ExternalLink size={15} aria-hidden="true" /> Search on YouTube</a>}
        {!available && !showLoading && !error && <p className="text-sm text-slate-600 dark:text-slate-400">In-app recommendations are currently unavailable. You can still search on YouTube.</p>}
      </form>
      {!showLoading && error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">{error} <button type="button" className="min-h-11 font-semibold underline" onClick={() => { if (failedAction === "search") void search(); else if (failedAction === "clear") void clear(); else { setLoading(true); setRetry(n => n + 1); } }}>Try again</button></p>}
      {showLoading && <VideoResultsSkeleton />}
      {!showLoading && result && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 wrap-anywhere text-sm font-medium text-slate-700 dark:text-slate-300">Suggested by topic · {result.query}</p>
          <button type="button" onClick={clear} disabled={loading} className="min-h-11 text-sm font-semibold text-indigo-700 hover:underline disabled:opacity-50 dark:text-indigo-300">Clear results</button>
        </div>
        {result.videos.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">No suitable videos were found. Try a more specific topic.</p>}
        <div className="skeleton-content grid gap-3">
          {result.videos.map(video => <article key={video.id} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]">
            {playing === video.id ? <iframe title={video.title} src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1`}
              className="aspect-video min-h-[200px] w-full bg-black" referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen /> : null}
            <div className="flex min-w-0 flex-col gap-3 p-3 @min-[30rem]:flex-row @min-[30rem]:items-start">
              {playing !== video.id && <div className="relative grid aspect-video w-full shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-200 dark:bg-slate-800 @min-[30rem]:w-56">
                <Youtube aria-hidden="true" className="size-10 text-slate-500 dark:text-slate-400" />
                {video.thumbnail && <img src={video.thumbnail} alt="" loading="lazy" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} className="absolute inset-0 size-full object-cover" />}
                {video.embeddable && <button type="button" aria-label={`Play ${video.title}`} onClick={() => setPlaying(video.id)}
                  className="group absolute inset-0 grid place-items-center focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white">
                  <span className="grid size-12 place-items-center rounded-full bg-black/80 text-white transition-colors group-hover:bg-red-600 group-focus-visible:bg-red-600"><Play size={23} fill="currentColor" aria-hidden="true" /></span>
                </button>}
                {video.duration && durationLabel(video.duration) && <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold text-white">{durationLabel(video.duration)}</span>}
              </div>}
              <div className="min-w-0 flex-1 space-y-2">
                <h3 className="wrap-anywhere text-base font-semibold leading-snug">{video.title}</h3>
                <p className="wrap-anywhere text-sm text-slate-600 dark:text-slate-400">YouTube · {video.channel}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {playing === video.id && <button type="button" onClick={() => setPlaying(null)} className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4B5CE8]">Close player</button>}
                  <a href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300"><ExternalLink size={15} aria-hidden="true" /> Watch on YouTube</a>
                </div>
              </div>
            </div>
          </article>)}
        </div>
      </>}
    </section>
  );
}

function VideoResultsSkeleton() {
  return <SkeletonFrame label="Loading video recommendations" className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-11 w-24" />
    </div>
    <div className="grid gap-3">
      {Array.from({ length: 4 }, (_, index) => <article key={index} className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]">
        <div className="flex min-w-0 flex-col gap-3 p-3 @min-[30rem]:flex-row @min-[30rem]:items-start">
          <Skeleton variant="rect" className="aspect-video w-full shrink-0 @min-[30rem]:w-56" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-6 w-4/5" />
            <Skeleton className="h-5 w-2/3" />
            <Skeleton variant="rect" className="h-11 w-32" />
          </div>
        </div>
      </article>)}</div>
  </SkeletonFrame>;
}

export function LearningVideosSkeleton() {
  return <section className="@container min-w-0 space-y-4">
    <div className="space-y-1">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Youtube aria-hidden="true" className="size-5 shrink-0 text-red-600 dark:text-red-400" /> Learning videos</h2>
      <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">Find YouTube videos related to this study set. Review the topic before searching.</p>
    </div>
    <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141926]">
      <Skeleton className="mb-2 h-5 w-16" />
      <div className="flex flex-col gap-2 @min-[30rem]:flex-row">
        <Skeleton variant="rect" className="h-12 min-w-0 flex-1" />
        <Skeleton variant="rect" className="h-12 w-full @min-[30rem]:w-32" />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">The search topic is sent to YouTube. Use a topic without personal information.</p>
      <div className="mt-1 flex flex-wrap gap-x-3"><Skeleton className="h-4 w-24" /><Skeleton className="h-4 w-24" /></div>
      <Skeleton className="mt-2 h-11 w-32" />
    </div>
    <VideoResultsSkeleton />
  </section>;
}
