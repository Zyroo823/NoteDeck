import { useState } from "react";
import type { AssessmentQuestion } from "../types/assessment";
import { assessmentStyles } from "./AssessmentViews";

export function MatchBoard({ questions, answers, onPair, onSubmit }: {
  questions: AssessmentQuestion[];
  answers: Record<string, string>;
  onPair: (questionId: string, choiceId: string) => void;
  onSubmit: () => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const count = Object.keys(answers).length;
  const tile = "flex w-full min-h-14 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-semibold wrap-anywhere";
  const idle = "border-slate-300 bg-white dark:border-slate-700 dark:bg-[#1c2336]";
  const chosen = "border-indigo-500 bg-indigo-50 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200";
  return <section aria-labelledby="match-title" className={assessmentStyles.panel}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="match-title" className="text-xl font-bold">Match</h2>
      <span className="font-mono-nums text-sm">{count} / {questions.length} paired</span>
    </div>
    <p className={`my-3 text-sm ${assessmentStyles.muted}`}>Choose a term, then its definition. Select a term again to change its pair.</p>
    <div className="grid grid-cols-2 items-start gap-2 sm:gap-5">
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Terms</h3>
        {questions.map((q, i) => <button type="button" key={q.id} id={`match-term-${q.id}`} aria-pressed={selected === q.id}
          className={`${tile} ${selected === q.id ? chosen : idle}`}
          onClick={() => { setSelected(q.id); setAnnouncement(`Choose a definition for ${q.prompt}.`); }}>
          <span className="font-mono-nums text-xs">{i + 1}</span>{q.prompt}
        </button>)}
      </div>
      <div className="space-y-2">
        <h3 className="text-sm font-bold">Definitions</h3>
        {questions[0].choices.map(choice => {
          const paired = questions.findIndex(q => answers[q.id] === choice.id);
          return <button key={choice.id} type="button" disabled={!selected}
            className={`${tile} flex-wrap ${paired >= 0 ? chosen : idle}`}
            onClick={() => {
              if (!selected) return;
              onPair(selected, choice.id);
              const term = questions.find(q => q.id === selected)!;
              setAnnouncement(`${term.prompt} paired with ${choice.label}.`);
              setSelected(null);
              document.getElementById(`match-term-${term.id}`)?.focus();
            }}>
            {paired >= 0 && <span className="text-xs font-bold">Term {paired + 1}</span>}
            <span>{choice.label}</span>
          </button>;
        })}
      </div>
    </div>
    <p role="status" className="sr-only">{announcement}</p>
    <button type="button" className={`mt-5 ${assessmentStyles.primary}`} disabled={count !== questions.length} onClick={onSubmit}>
      Check pairs
    </button>
  </section>;
}
