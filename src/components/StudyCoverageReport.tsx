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
  const skipped = coverage.returnedCards === undefined
    ? (coverage.skippedWithoutDefinition ?? 0) + (coverage.skippedDuplicates ?? 0)
    : coverage.files.reduce((count, file) => count + (file.skipped?.length ?? 0), 0);
  return <details className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Source coverage · {cards.length} {cards.length === 1 ? "card" : "cards"}
      {(coverage.returnedCards !== undefined || skipped > 0) && ` · ${skipped} skipped`}
    </summary>
    {coverage.returnedCards !== undefined && <p className="mt-3">{coverage.returnedCards} card candidates returned by AI.</p>}
    {coverage.files.some(file => file.skipped?.some(term => term.reason === "unverified source concept")) && <p className="mt-2 text-amber-700 dark:text-amber-300">Some source concepts still need review. Check the skipped terms below.</p>}
    {Boolean(coverage.recoveredFromSource) && <p>{coverage.recoveredFromSource} cards recovered from explicit source definitions.</p>}
    {Boolean(coverage.skippedDuplicates) && <p className="mt-3">{coverage.skippedDuplicates} duplicate candidates removed.</p>}
    {Boolean(coverage.possibleDuplicates?.length) && <p className="mt-3">
      Similar terms kept for review (up to 10) · {coverage.possibleDuplicates?.map(pair => pair.join(" / ")).join(", ")}
    </p>}
    {coverage.files.map((file, index) => <section key={index} className="mt-3 space-y-1">
      <h4 className="font-semibold">{file.name} · {file.count} {file.kind}s checked</h4>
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
      {Boolean(file.skipped?.length) && <details>
        <summary className="cursor-pointer font-medium">Skipped terms ({file.skipped?.length})</summary>
        <ul className="list-disc pl-5">
          {file.skipped?.map(({ unit, term, reason }, index) => <li key={index}>
            {term || "Untitled candidate"} · {file.kind} {unit} · {reason === "no source explanation" ? "AI found no explanation or example" : reason}
          </li>)}
        </ul>
      </details>}
    </section>)}
    {onRegenerate && <div className="mt-4">
      <button type="button" onClick={onRegenerate} className="font-semibold text-indigo-600 underline dark:text-indigo-300">Regenerate as a new set</button>
      <p className="mt-1">Upload the original file again to make a fresh copy and keep this set with your edits.</p>
    </div>}
  </details>;
}
