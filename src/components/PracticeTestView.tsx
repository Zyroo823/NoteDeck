import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState, type FormEvent } from "react";
import { ClipboardCheck, ClipboardList } from "lucide-react";
import type { LibrarySetSummary } from "@/src/types/api";
import type { AssessmentMode } from "@/src/types/assessment";
import { assessmentPath } from "@/src/lib/assessmentRoutes";

export function PracticeTestView({ onNavigate, mode = "test" }: {
  onNavigate: (path: string) => void;
  mode?: AssessmentMode;
}) {
  const [decks, setDecks] = useState<LibrarySetSummary[] | null>(null);
  const [deckId, setDeckId] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const showLoading = useSkeletonLoading(!decks && !error);
  const mock = mode === "mock";
  const match = mode === "match";
  const label = match ? "Match" : mock ? "Mock Test" : "Practice Test";
  const Icon = mock ? ClipboardList : ClipboardCheck;
  const Heading = mock ? "h1" : "h2";

  useEffect(() => {
    const controller = new AbortController();
    async function loadDecks() {
      try {
        const res = await fetch("/api/library", { signal: controller.signal });
        if (!res.ok) throw new Error();
        const { sets } = (await res.json()) as { sets: LibrarySetSummary[] };
        if (!controller.signal.aborted) setDecks(sets);
      } catch {
        if (!controller.signal.aborted) setError("Could not load your study sets. Try again.");
      }
    }
    void loadDecks();
    return () => controller.abort();
  }, [retry]);

  const eligible = decks?.filter(set => match ? set.canMatch : mock ? set.canMockTest : set.canStartTest);
  const selectedSet = eligible?.find(set => set.id === deckId);

  function startTest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedSet) onNavigate(assessmentPath(selectedSet.id, mode));
  }

  return (
    <section className={match ? "space-y-3 p-5" : "max-w-xl space-y-3"}>
      <Heading className={`flex items-center gap-2 ${match ? "text-xl font-bold" : mock ? "text-2xl font-semibold" : "text-lg font-semibold"}`}>
        {!match && <Icon aria-hidden="true" className="size-5 text-[#5B6CFA]" />}
        {label}
      </Heading>
      {match && <p className="text-sm text-slate-600 dark:text-slate-300">Pair up to six terms with their definitions. Choose a study set to play.</p>}
      {mock && <p className="text-sm text-slate-600 dark:text-slate-400">Choose a set for 50 very hard situational and identification questions, one at a time.</p>}
      <div className={match ? undefined : `rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#141926]${!error && !eligible ? " min-h-32" : ""}`}>
        {showLoading ? <PracticePickerSkeleton /> : error ? (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error} <button type="button" className="min-h-11 font-semibold underline" onClick={() => { setError(""); setRetry(n => n + 1); }}>Try again</button></p>
        ) : !eligible ? null : eligible.length === 0 ? (
          <>
            <p className="text-sm text-slate-600 dark:text-slate-300">{match ? "Add at least three cards with distinct terms and definitions to play Match." : mock
              ? "Add study notes or flashcards to a set before generating a Mock Test."
              : "Add at least one flashcard with a term and definition to prepare a Practice Test."}</p>
            <button type="button" onClick={() => onNavigate("/sets/new")}
              className="mt-2 min-h-11 rounded-lg text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300">
              Create a flashcard set
            </button>
          </>
        ) : (
          <form onSubmit={startTest} className="skeleton-content space-y-4">
            <label htmlFor="practice-deck" className="block text-sm font-medium">Choose a study set</label>
            <select id="practice-deck" required value={deckId} onChange={(event) => setDeckId(event.target.value)}
              className="h-11 w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-sm focus-visible:outline-2 focus-visible:outline-indigo-500 dark:border-slate-700 dark:bg-[#0B0E17]">
              <option value="" disabled>Select a set</option>
              {eligible.map((deck) => (
                <option value={deck.id} key={deck.id}>{deck.title} ({deck.savedFrom?.kind === "mock" ? `${deck.mockQuestionCount} questions` : deck.savedFrom?.kind === "practice" ? `${deck.practiceQuestionCount} questions` : `${deck.cardCount} cards`})</option>
              ))}
            </select>
            <button type="submit" disabled={!selectedSet}
              className="min-h-11 rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-50">
              {match ? "Play Match" : mock ? "Open Mock Test" : "Open Test"}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}


function PracticePickerSkeleton() {
  return <SkeletonFrame label="Loading study sets" className="space-y-4"><Skeleton variant="text" className="h-5 w-36" /><Skeleton variant="rect" className="h-[52px] w-full" /><Skeleton variant="rect" className="h-11 w-36" /></SkeletonFrame>;
}
