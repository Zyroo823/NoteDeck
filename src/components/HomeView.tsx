import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, FileText, Layers, Plus, Sparkles } from "lucide-react";
import type { JumpBackInItem, RecentActivityItem } from "@/src/types/api";
import { assessmentPath } from "@/src/lib/assessmentRoutes";

const carouselLayout = "flex snap-x snap-mandatory scroll-px-0.5 gap-4 overflow-x-auto px-0.5 pb-1 [scrollbar-width:none]";
const jumpBackCard = "flex min-w-0 shrink-0 basis-full snap-start flex-col justify-between sm:min-w-[290px] sm:max-w-[380px] sm:flex-1 sm:basis-auto rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]";
const recentGrid = "grid gap-3 sm:grid-cols-2";
const recentCard = "flex w-full min-w-0 items-center gap-3.5 rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#141926]";
interface HomeViewProps {
  onNavigate: (path: string) => void;
  onOpenGenerate: () => void;
}

export function HomeView({ onNavigate, onOpenGenerate }: HomeViewProps) {
  const [jumpBackIn, setJumpBackIn] = useState<JumpBackInItem[]>([]);
  const [recents, setRecents] = useState<RecentActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const showLoading = useSkeletonLoading(loading);
  const [retry, setRetry] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");
  const [carouselEdges, setCarouselEdges] = useState({ previous: false, next: false });
  const carouselRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function loadHome() {
      setLoading(true);
      setErrorMessage("");
      try {
        const res = await fetch("/api/home");
        const data = (await res.json()) as {
          jumpBackIn?: JumpBackInItem[];
          recents?: RecentActivityItem[];
          error?: string;
        };
        if (!res.ok) {
          if (active) setErrorMessage(data.error ?? "Failed to load your dashboard.");
          return;
        }
        if (active) {
          setJumpBackIn(data.jumpBackIn ?? []);
          setRecents(data.recents ?? []);
        }
      } catch {
        if (active) setErrorMessage("Network error while loading your dashboard.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadHome();
    return () => {
      active = false;
    };
  }, [retry]);

  useEffect(() => {
    const carousel = carouselRef.current;
    if (!carousel) return;
    function update() {
      if (!carousel) return;
      const { scrollWidth, clientWidth, scrollLeft } = carousel;
      setCarouselEdges({ previous: scrollLeft > 2, next: scrollWidth - clientWidth - scrollLeft > 2 });
    }
    const observer = new ResizeObserver(update);
    observer.observe(carousel);
    carousel.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      carousel.removeEventListener("scroll", update);
    };
  }, [showLoading, jumpBackIn]);

  function scrollCarousel(direction: -1 | 1) {
    const carousel = carouselRef.current;
    const card = carousel?.firstElementChild;
    if (!carousel || !card) return;
    const gap = Number.parseFloat(getComputedStyle(carousel).columnGap) || 0;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    carousel.scrollBy({ left: direction * (card.getBoundingClientRect().width + gap), behavior: reduceMotion ? "instant" : "smooth" });
  }

  return (
    <div className="space-y-8">
      {!showLoading && errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
        >
          {errorMessage} <button type="button" onClick={() => setRetry(value => value + 1)} className="min-h-11 px-2 font-semibold underline">Try again</button>
        </div>
      ) : null}

      <section aria-labelledby="jump-back-heading" className="space-y-4">
        <div className="flex min-h-10 items-center justify-between gap-4">
          <h1 id="jump-back-heading" className="text-2xl font-bold tracking-tight">
            Jump back in
          </h1>

          {carouselEdges.previous || carouselEdges.next ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollCarousel(-1)}
                disabled={!carouselEdges.previous}
                aria-label="Scroll carousel left"
                className="flex size-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition enabled:hover:bg-slate-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:border-slate-800 dark:bg-[#141926] dark:text-slate-200 dark:enabled:hover:bg-[#1C2336]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => scrollCarousel(1)}
                disabled={!carouselEdges.next}
                aria-label="Scroll carousel right"
                className="flex size-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition enabled:hover:bg-slate-100 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:border-slate-800 dark:bg-[#141926] dark:text-slate-200 dark:enabled:hover:bg-[#1C2336]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          ) : null}
        </div>

        {showLoading ? (
          <JumpBackSkeleton />
        ) : errorMessage ? null : jumpBackIn.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-[#141926]">
            <h2 className="text-lg font-bold">Start building your study library</h2>
            <p className="mt-1 max-w-xl text-sm text-slate-600 dark:text-slate-400">
              Create flashcards manually or paste your lecture notes and slides to generate flashcards and a study guide automatically.
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={onOpenGenerate}
                className="inline-flex items-center gap-2 rounded-xl bg-[#494bd2] px-4 py-2.5 text-sm font-semibold text-white whitespace-nowrap transition hover:bg-[#4B5CE8]"
              >
                <Sparkles className="h-4 w-4" />
                Generate with AI
              </button>
              <button
                type="button"
                onClick={() => onNavigate("/sets/new")}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-[#1C2336]"
              >
                <Plus className="h-4 w-4" />
                Create flashcard set
              </button>
            </div>
          </div>
        ) : (
          <div
            ref={carouselRef}
            className={carouselLayout + " skeleton-content"}
          >
            {jumpBackIn.map((item) => (
              <article
                key={item.id}
                className={jumpBackCard}
              >
                <div>
                  <h2 className="line-clamp-2 wrap-anywhere text-lg font-bold leading-snug text-slate-900 dark:text-white">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    {item.lastScorePct !== null ? (
                      <>
                        You got{" "}
                        <span className="font-mono-nums font-semibold text-slate-900 dark:text-white">
                          {item.lastScorePct}%
                        </span>{" "}
                        on your last {item.lastAssessmentLabel ?? "test"}
                      </>
                    ) : (
                      <>
                        <span className="font-mono-nums font-semibold text-slate-900 dark:text-white">
                          {item.cardCount}
                        </span>{" "}
                        cards ready to review
                      </>
                    )}
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate(assessmentPath(item.id, item.lastAssessmentMode))}
                    className="rounded-full bg-[#494bd2] px-4 py-2 text-sm font-semibold text-white whitespace-nowrap transition hover:bg-[#4B5CE8] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA]"
                  >
                    {item.lastAssessmentMode ? `Open ${item.lastAssessmentLabel}` : "Continue"}
                  </button>

                  <span className="font-mono-nums text-xs text-slate-600 dark:text-slate-400">
                    {item.cardCount} {item.cardCount === 1 ? "card" : "cards"}
                  </span>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="recents-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 id="recents-heading" className="text-xl font-bold tracking-tight">
            Recents
          </h2>
          {recents.length > 0 ? (
            <button
              type="button"
              onClick={() => onNavigate("/library")}
              className="text-sm font-semibold text-[#494bd2] hover:underline whitespace-nowrap dark:text-[#a5b4fc]"
            >
              View all
            </button>
          ) : null}
        </div>

        {showLoading ? (
          <RecentSkeleton />
        ) : errorMessage ? null : recents.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Recent flashcard sets and study guides will appear here once created.
          </p>
        ) : (
          <div className={recentGrid + " skeleton-content"}>
            {recents.map((item) => (
              <button
                key={`${item.kind}-${item.id}`}
                type="button"
                onClick={() =>
                  onNavigate(item.kind === "set" ? `/sets/${item.id}` : `/guides/${item.id}`)
                }
                className={recentCard + " text-left transition hover:border-[#5B6CFA]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:hover:bg-[#1C2336]"}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    item.kind === "set"
                      ? "bg-[#5B6CFA]/15 text-[#5B6CFA]"
                      : "bg-[#2DD4BF]/15 text-[#2DD4BF]"
                  }`}
                >
                  {item.kind === "set" ? (
                    <Layers className="h-5 w-5" />
                  ) : (
                    <FileText className="h-5 w-5" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 wrap-anywhere text-sm font-bold text-slate-900 dark:text-white sm:truncate">
                    {item.title}
                  </p>
                  <div className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-mono-nums">
                      {item.kind === "set"
                        ? `${item.cardCount} ${item.cardCount === 1 ? "card" : "cards"}`
                        : "Study guide"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>by you</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function JumpBackSkeleton() {
  return <SkeletonFrame label="Loading recent study sets" className={carouselLayout}>
    {Array.from({ length: 3 }, (_, index) => <article key={index} className={jumpBackCard}>
      <div>
        <Skeleton className="h-[1.55rem] w-3/4" />
        <Skeleton className="mt-2 h-5 w-2/3" />
      </div>
      <div className="mt-6 flex items-center justify-between gap-3">
        <Skeleton variant="rect" className="h-9 w-24 rounded-full" />
        <Skeleton className="h-4 w-12" />
      </div>
    </article>)}</SkeletonFrame>;
}
function RecentSkeleton() {
  return <SkeletonFrame label="Loading recent activity" className={recentGrid}>
    {Array.from({ length: 6 }, (_, index) => <div key={index} className={recentCard}>
      <Skeleton variant="rect" className="size-10" />
      <div className="min-w-0 flex-1">
        <Skeleton className="h-5 w-3/4" />
        <Skeleton className="mt-0.5 h-4 w-1/2" />
      </div>
    </div>)}</SkeletonFrame>;
}
