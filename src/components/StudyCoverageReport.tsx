import type { StudyCoverage } from "@/src/lib/schemas";

export function studyTopicHeadings(coverage?: StudyCoverage) {
  return new Map(coverage?.files.flatMap(file =>
    file.groups.map(group => [group.id, group.topic] as const)));
}

export function StudyCoverageReport({ coverage, cards, onRegenerate }: {
  coverage: StudyCoverage;
  cards: readonly { sourceGroup?: number }[];
  onRegenerate?: () => void;
}) {
  const groupCounts = new Map<number, number>();
  for (const { sourceGroup } of cards) {
    if (sourceGroup !== undefined) groupCounts.set(sourceGroup, (groupCounts.get(sourceGroup) ?? 0) + 1);
  }
  return <details className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Source coverage · {cards.length} flashcards
      {Boolean(coverage.skippedWithoutDefinition) && ` · ${coverage.skippedWithoutDefinition} skipped (no usable definition)`}
    </summary>
    {Boolean(coverage.skippedDuplicates) && <p className="mt-3">{coverage.skippedDuplicates} duplicate candidates removed.</p>}
    {Boolean(coverage.possibleDuplicates?.length) && <p className="mt-3">
      Similar terms kept for review (up to 10) · {coverage.possibleDuplicates?.map(pair => pair.join(" / ")).join(", ")}
    </p>}
    {coverage.files.map((file, index) => <section key={index} className="mt-3 space-y-1">
      <h4 className="font-semibold">{file.name} · {file.count} {file.kind === "page" ? "pages" : "slides"} checked</h4>
      <ul className="list-disc pl-5">
        {file.groups.map(group => {
          const count = groupCounts.get(group.id) ?? 0;
          return <li key={group.id}>
            {group.topic} · {group.from === group.to ? `${file.kind} ${group.from}` : `${file.kind}s ${group.from}–${group.to}`} · {count} {count === 1 ? "card" : "cards"}
          </li>;
        })}
      </ul>
      {file.noCards.length > 0 && <p>No cards from {file.kind}s {file.noCards.join(", ")}.</p>}
      {file.duplicatesOnly.length > 0 && <p>Only repeated or skipped terms from {file.kind}s {file.duplicatesOnly.join(", ")}.</p>}
    </section>)}
    {onRegenerate && <div className="mt-4">
      <button type="button" onClick={onRegenerate} className="font-semibold text-indigo-600 underline dark:text-indigo-300">Regenerate as a new set</button>
      <p className="mt-1">Upload the original file again to make a fresh copy and keep this set with your edits.</p>
    </div>}
  </details>;
}
