import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState } from "react";
import { PracticeTestView } from "@/src/components/PracticeTestView";
import { AssessmentSession, AssessmentOptionsSkeleton } from "@/src/components/TestMode";
import { mockTestPath } from "@/src/lib/assessmentRoutes";
import type { StudySetDetail } from "@/src/types/api";
import type { AccountSettings } from "@/src/lib/schemas";
import { PublishControl } from "./PublishControl";

export function ActivityPage({ setId, onNavigate, onAttemptSaved, preferences }: {
  setId: string | null;
  preferences?: AccountSettings;
  onNavigate: (path: string) => void;
  onAttemptSaved: () => void;
}) {
  return setId
    ? <ActivityAttempt key={setId} setId={setId} onNavigate={onNavigate} onAttemptSaved={onAttemptSaved} preferences={preferences} />
    : <PracticeTestView mode="mock" onNavigate={onNavigate} />;
}

function ActivityAttempt({ setId, onNavigate, onAttemptSaved, preferences }: {
  setId: string;
  preferences?: AccountSettings;
  onNavigate: (path: string) => void;
  onAttemptSaved: () => void;
}) {
  const [set, setSet] = useState<StudySetDetail["set"]>();
  const [error, setError] = useState("");
  const showLoading = useSkeletonLoading((!set || !preferences) && !error);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    async function loadSet() {
      try {
        const response = await fetch(`/api/sets/${encodeURIComponent(setId)}`, { signal: controller.signal });
        if (!response.ok) {
          if (!controller.signal.aborted) {
            setError(response.status === 404 ? "This study set is unavailable." : "Could not load this study set.");
          }
          return;
        }
        const detail = await response.json() as StudySetDetail;
        if (!controller.signal.aborted) setSet(detail.set);
      } catch {
        if (!controller.signal.aborted) setError("Could not load this study set.");
      }
    }
    void loadSet();
    return () => controller.abort();
  }, [setId, retry]);

  return <div className="mx-auto max-w-3xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      {!set && showLoading ? <SkeletonFrame label="Loading set title" className="min-w-0"><Skeleton className="h-8 w-36 max-w-full" /></SkeletonFrame> : <h1 className="min-w-0 wrap-anywhere text-2xl font-bold">{set?.title ?? "Mock Test"}</h1>}
      {!set && showLoading && <SkeletonFrame label="Loading visibility control"><Skeleton variant="rect" className="h-11 w-[10.5rem]" /></SkeletonFrame>}
      {set && <PublishControl setId={setId} kind="mock" initial={set.publications?.mock} initialLikes={set.publicLikes?.mock} ready={Boolean(set.readyMockTypes?.length || set.mockQuizReady)}
        onSaved={(publication, likes) => setSet(previous => previous && ({ ...previous, publications: { ...previous.publications, mock: publication }, publicLikes: { ...previous.publicLikes, mock: likes } }))} />}
      <button type="button" onClick={() => onNavigate(mockTestPath)}
        className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-[#1C2336]">
        Choose another set
      </button>
    </div>
    {set?.savedFrom && <p className="wrap-anywhere text-sm text-slate-600 dark:text-slate-400">Saved from {set.savedFrom.ownerName}</p>}
    {showLoading ? <AssessmentOptionsSkeleton mock /> : error ? (
      <div className="space-y-2 text-sm">
        <p role="alert">{error}</p>
        <button type="button" onClick={() => { setError(""); setRetry(count => count + 1); }}
          className="min-h-11 font-semibold text-indigo-700 hover:underline dark:text-indigo-300">Try again</button>
      </div>
    ) : set && preferences ? (
      <AssessmentSession setId={set.id} title={set.title} active mode="mock" readyBank={set.mockQuizReady} mockConfig={set} savedMock={set.savedFrom?.kind === "mock"}
        preferences={preferences} onBankPrepared={() => setRetry(count => count + 1)} onAttemptSaved={onAttemptSaved} />
    ) : (
      <AssessmentOptionsSkeleton mock />
    )}
  </div>;
}
