import { useEffect, useRef, useState, type ReactNode } from "react";

export function Skeleton({ variant = "text", className = "" }: {
  variant?: "text" | "circle" | "rect";
  className?: string;
}) {
  const shape = variant === "circle" ? "rounded-full" : variant === "rect" ? "rounded-xl" : "rounded";
  return <span aria-hidden="true" className={`skeleton-block block shrink-0 bg-slate-200 dark:bg-[#1C2336] ${shape} ${className}`} />;
}

export function SkeletonFrame({ label, className = "", children, as: Element = "div" }: {
  label: string; className?: string; children: ReactNode; as?: "div" | "main";
}) {
  return <Element role="status" aria-busy="true" aria-label={label} className={`skeleton-frame ${className}`}>{children}</Element>;
}

// Reserve the placeholder immediately, reveal it after 150ms, and
// keep it mounted for 300ms after the 120ms fade-in completes.
export function useSkeletonLoading(pending: boolean) {
  const [holding, setHolding] = useState(false);
  const visibleSince = useRef(0);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    if (pending) {
      if (!visibleSince.current) {
        timer = setTimeout(() => {
          visibleSince.current = performance.now();
          setHolding(true);
        }, 150);
      }
    } else if (visibleSince.current) {
      timer = setTimeout(() => {
        visibleSince.current = 0;
        setHolding(false);
      }, Math.max(0, 420 - (performance.now() - visibleSince.current)));
    }
    return () => clearTimeout(timer);
  }, [pending]);
  return pending || holding;
}
