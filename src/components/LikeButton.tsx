import { useEffect, useRef, useState } from "react";
import { Star } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import type { LikeState, MaterialKind } from "../types/discovery";

type LikeUpdate = { id: string; kind: MaterialKind; state: LikeState };
export const likeChangedEvent = "notedeck:like-changed";

export function LikeButton({ id, kind, state }: LikeUpdate) {
  const [value, setValue] = useState(state);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const busy = useRef(false);
  const reducedMotion = useReducedMotion() || (typeof document !== "undefined" && document.documentElement.dataset.reduceMotion === "true");
  useEffect(() => {
    if (!busy.current) setValue(state);
  }, [id, kind, state.likeCount, state.liked, state.canLike]);
  useEffect(() => {
    function sync(event: Event) {
      const update = (event as CustomEvent<LikeUpdate>).detail;
      if (update.id === id && update.kind === kind && !busy.current) setValue(update.state);
    }
    window.addEventListener(likeChangedEvent, sync);
    return () => window.removeEventListener(likeChangedEvent, sync);
  }, [id, kind]);

  async function toggle() {
    if (busy.current || !value.canLike) return;
    const previous = value;
    const liked = !previous.liked;
    busy.current = true;
    setPending(true);
    setError("");
    setValue({ ...previous, liked, likeCount: Math.max(0, previous.likeCount + (liked ? 1 : -1)) });
    try {
      const response = await fetch(`/api/discovery/materials/${kind}/${encodeURIComponent(id)}/like`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ liked }),
      });
      const result = await response.json().catch(() => null) as (LikeState & { error?: string }) | null;
      if (!response.ok || !result) throw new Error(result?.error ?? "Could not save your like.");
      setValue(result);
      window.dispatchEvent(new CustomEvent<LikeUpdate>(likeChangedEvent, { detail: { id, kind, state: result } }));
    } catch (failure) {
      setValue(previous);
      setError(failure instanceof Error ? failure.message : "Could not save your like.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const label = value.canLike ? (value.liked ? "Remove like" : "Like this set") : "You cannot like your own set";
  return <div className="relative shrink-0">
    <button type="button" disabled={pending || !value.canLike} aria-label={`${label}, ${value.likeCount} likes`}
      aria-pressed={value.liked} aria-busy={pending} title={error || label} onClick={() => void toggle()}
      className={`inline-flex min-h-10 min-w-14 items-center justify-center gap-1.5 rounded-xl border px-2.5 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:cursor-default ${value.liked
        ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/15 dark:text-indigo-300"
        : "border-slate-200 text-slate-600 enabled:hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:enabled:hover:bg-[#1C2336]"}`}>
      <motion.span initial={false} animate={reducedMotion ? { scale: 1 } : { scale: value.liked ? [1, 1.27, 1] : [1, 0.88, 1] }}
        transition={{ duration: 0.22, ease: "easeOut" }} className="inline-flex">
        <Star aria-hidden="true" className="size-4" fill={value.liked ? "currentColor" : "none"} strokeWidth={1.8} />
      </motion.span>
      {value.likeCount}
    </button>
    {error && <p role="alert" title={error} className="mt-1 max-w-24 text-center text-xs text-red-700 dark:text-red-300">Like failed. Retry.</p>}
  </div>;
}
