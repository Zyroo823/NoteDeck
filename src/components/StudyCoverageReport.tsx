import type { StudyCoverage } from "@/src/lib/schemas";

export function studyTopicHeadings(coverage?: StudyCoverage) {
  return new Map(coverage?.files.flatMap(file =>
    file.groups.map(group => [group.id, group.topic] as const)));
}

export function StudyCoverageReport({ coverage }: { coverage: StudyCoverage }) {
  return <details className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700">
    <summary className="cursor-pointer font-semibold">Source coverage · {coverage.totalCards} generated flashcards</summary>
    {coverage.files.map((file, index) => <section key={index} className="mt-3 space-y-1">
      <h4 className="font-semibold">{file.name} · {file.count} {file.kind === "page" ? "pages" : "slides"} checked</h4>
      <ul className="list-disc pl-5">
        {file.groups.map(group => <li key={group.id}>
          {group.topic} · {group.from === group.to ? `${file.kind} ${group.from}` : `${file.kind}s ${group.from}–${group.to}`} · {group.cards} new {group.cards === 1 ? "card" : "cards"}
        </li>)}
      </ul>
      {file.noCards.length > 0 && <p>No cards from {file.kind}s {file.noCards.join(", ")}.</p>}
      {file.duplicatesOnly.length > 0 && <p>Repeated terms merged into earlier cards from {file.kind}s {file.duplicatesOnly.join(", ")}.</p>}
    </section>)}
  </details>;
}
