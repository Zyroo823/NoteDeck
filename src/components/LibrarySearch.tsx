import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ChevronRight, Search, X } from "lucide-react";
import type { AuthUser, LibraryGuideSummary, LibrarySetSummary } from "../types/api";
import { materialLabels, type DiscoveryResult, type LikeState, type MaterialKind, type PublicProfile } from "../types/discovery";
import { publicText } from "../lib/publicText";
import { ProfileAvatar } from "./ProfileAvatar";
import { assessmentPath } from "../lib/assessmentRoutes";
import { LikeButton } from "./LikeButton";

const filters = [
  ["all", "All"], ["library", "Your library"], ["users", "Users"], ["flashcards", "Flashcards"],
  ["practice", "Practice Tests"], ["mock", "Mock Tests"], ["guides", "Study guides"],
] as const;
type Filter = typeof filters[number][0];
type Kind = DiscoveryResult["kind"] | "guides";
type Row = { key: string; title: string; kind: Kind; owner: PublicProfile; detail: string; path: string; like?: { id: string; kind: MaterialKind; state: LikeState } };
const countLabel = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"}`;
const labelFor = (kind: Kind) => kind === "users" ? "Users" : kind === "guides" ? "Study guides" : materialLabels[kind];
export const publicPath = (kind: DiscoveryResult["kind"], id: string) => `/discover/${kind}/${encodeURIComponent(id)}`;

function publicRow(result: DiscoveryResult): Row {
  return {
    key: `public:${result.kind}:${result.id}`, title: result.title, kind: result.kind, owner: result.owner,
    detail: result.kind === "users" ? countLabel(result.itemCount, "public set") :
      `${result.owner.name} · ${countLabel(result.itemCount, result.kind === "flashcards" ? "card" : "question")}`,
    path: publicPath(result.kind, result.id),
    like: result.kind === "users" ? undefined : { id: result.id, kind: result.kind, state: result },
  };
}

export function LibrarySearch({ initialQuery, onNavigate, user, onClose }: {
  initialQuery: string; onNavigate: (path: string) => void; user: AuthUser; onClose?: () => void;
}) {
  const mobile = Boolean(onClose);
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(mobile);
  const [filter, setFilter] = useState<Filter>("all");
  const [library, setLibrary] = useState<Row[]>();
  const [libraryError, setLibraryError] = useState(false);
  const [results, setResults] = useState<DiscoveryResult[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [active, setActive] = useState(-1);
  const [retry, setRetry] = useState(0);
  const [offset, setOffset] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const term = query.trim();
  const global = Boolean(term && filter !== "library" && filter !== "guides");
  const showLibraryLoading = useSkeletonLoading(open && !library && !libraryError);
  const showPublicLoading = useSkeletonLoading(open && global && loading);
  const showLoading = showLibraryLoading || showPublicLoading;

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setLibraryError(false);
    fetch("/api/library", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const { sets, guides } = await response.json() as { sets: LibrarySetSummary[]; guides: LibraryGuideSummary[] };
      const owner = { id: user.id, name: user.name, avatarId: user.avatarId, frameId: user.frameId, avatarUrl: user.avatarUrl };
      const items = [
        ...sets.flatMap(set => [
          ...(!set.savedFrom || set.savedFrom.kind === "flashcards" || set.cardCount ? [{ key: `own:sets:${set.id}`, title: set.title, kind: "flashcards" as const, owner, updatedAt: set.updatedAt,
            detail: countLabel(set.cardCount, "card") + (set.savedFrom ? ` · Saved from ${set.savedFrom.ownerName}` : ""), path: assessmentPath(set.id),
            like: set.publicLikes?.flashcards ? { id: set.id, kind: "flashcards" as const, state: set.publicLikes.flashcards } : undefined }] : []),
          ...(["practice", "mock"] as const).flatMap(kind => {
            const count = kind === "practice" ? set.practiceQuestionCount : set.mockQuestionCount;
            return count ? [{ key: `own:${kind}:${set.id}`, title: set.title, kind, owner, updatedAt: set.updatedAt,
              detail: countLabel(count, "question") + (set.savedFrom ? ` · Saved from ${set.savedFrom.ownerName}` : ""), path: assessmentPath(set.id, kind === "practice" ? "test" : "mock"),
              like: set.publicLikes?.[kind] ? { id: set.id, kind, state: set.publicLikes[kind] } : undefined }] : [];
          }),
        ]),
        ...guides.map(guide => ({ key: `own:guides:${guide.id}`, title: guide.title, kind: "guides" as const, owner, updatedAt: guide.updatedAt,
          detail: countLabel(guide.termCount, "term"), path: `/guides/${encodeURIComponent(guide.id)}` })),
      ].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
      if (!controller.signal.aborted) setLibrary(items);
    }).catch(() => { if (!controller.signal.aborted) setLibraryError(true); });
    return () => controller.abort();
  }, [open, retry, user]);

  useEffect(() => {
    if (!open || !global) { setLoading(false); return; }
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q: term, type: filter, limit: "20", offset: String(offset) });
        const response = await fetch(`/api/discovery/search?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const page = await response.json() as { results: DiscoveryResult[]; total: number };
        if (!controller.signal.aborted) {
          setResults(previous => offset ? [...previous, ...page.results] : page.results);
          setTotal(page.total);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, global, term, filter, retry, offset]);

  useEffect(() => {
    if (mobile || !open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) { setOpen(false); setResults([]); setTotal(0); setOffset(0); setActive(-1); }
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [mobile, open]);

  const own = (library ?? []).filter(row => (filter === "all" || filter === "library" || row.kind === filter) &&
    row.title.toLowerCase().includes(term.toLowerCase()));
  const groups = [
    { label: "Your library", rows: showLibraryLoading ? [] : own.slice(0, 24) },
    ...(["users", "flashcards", "practice", "mock"] as const).map(kind => ({
      label: labelFor(kind), rows: global && !showPublicLoading ? results.filter(result => result.kind === kind).map(publicRow) : [],
    })),
  ].filter(group => group.rows.length);
  const rows = groups.flatMap(group => group.rows);
  function resetPublic() { setResults([]); setTotal(0); setOffset(0); setActive(-1); setError(false); }
  function close() { setOpen(false); resetPublic(); }
  function navigate(path: string) { close(); onNavigate(path); }
  function openLibrary() {
    const params = new URLSearchParams();
    if (term) params.set("q", term);
    if (filter === "flashcards") params.set("type", "sets");
    if (filter === "guides") params.set("type", "guides");
    navigate(params.size ? `/library?${params}` : "/library");
  }
  function changeQuery(value: string) { setQuery(value); setOpen(true); if (value.trim() !== term) resetPublic(); }
  function keys(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (onClose) onClose(); else { close(); input.current?.focus(); }
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (!rows.length) return;
      const next = active < 0 ? (event.key === "ArrowDown" ? 0 : rows.length - 1) :
        (active + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      setActive(next);
      requestAnimationFrame(() => document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: "nearest" }));
    } else if (event.key === "Enter" && event.target === input.current) {
      event.preventDefault();
      if (open && active >= 0 && rows[active]) navigate(rows[active].path);
      else openLibrary();
    }
  }

  return <div ref={root} onKeyDown={keys} className={mobile ? "flex h-full min-h-0 flex-col" : "relative hidden min-w-0 max-w-xl flex-1 md:block"}
    onBlur={event => { if (!mobile && !event.currentTarget.contains(event.relatedTarget)) close(); }}>
    <div className={mobile ? "flex items-center gap-2 border-b border-slate-200 bg-white px-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-3 dark:border-slate-800 dark:bg-[#141926]" : "relative"}>
      {mobile && <><h2 id="mobile-navigation-title" className="sr-only">Search your library</h2>
        <button type="button" aria-label="Back" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-xl hover:bg-slate-100 dark:hover:bg-[#1C2336]"><ArrowLeft className="size-5" /></button></>}
      <div className="relative min-w-0 flex-1">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" />
        <input ref={input} role="combobox" aria-label="Search your library and public material" aria-expanded={open}
          aria-controls={open ? listId : undefined} aria-autocomplete="list" aria-activedescendant={open && active >= 0 && rows[active] ? `${listId}-${active}` : undefined}
          type="search" data-initial-focus="" enterKeyHint="search" value={query} maxLength={120} autoComplete="off"
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onChange={event => changeQuery(event.target.value)} placeholder="Search your library or discover study material"
          className={`w-full rounded-full border border-slate-200 bg-slate-100 pl-10 pr-10 text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] [&::-webkit-search-cancel-button]:hidden dark:border-slate-800 dark:bg-[#141926] dark:text-slate-100 ${mobile ? "h-12 text-base" : "h-10 text-sm"}`} />
        {query && <button type="button" onClick={() => { changeQuery(""); input.current?.focus(); }} aria-label="Clear search"
          className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white"><X className="size-4" /></button>}
      </div>
    </div>
    {open && <div className={mobile ? "flex min-h-0 flex-1 flex-col" : "absolute z-40 mt-2 flex max-h-[min(75dvh,42rem)] w-[max(100%,25rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#141926]"}>
      <div role="group" aria-label="Filter search results" className="flex shrink-0 flex-wrap gap-1.5 border-b border-slate-200 p-3 dark:border-slate-800">
        {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value}
          onClick={() => { if (filter !== value) { setFilter(value); resetPublic(); } }}
          className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${filter === value ? "border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-400/30 dark:bg-indigo-400/15 dark:text-indigo-200" : "border-slate-200 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-[#1C2336]"}`}>{label}</button>)}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
        <div id={listId} role="listbox" aria-label="Search results">
          {showLibraryLoading && <SearchResultsSkeleton label="Loading library results" />}
          {groups.map(group => <section key={group.label} role="group" aria-label={group.label} className="pb-2">
            <h3 className="px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400">{group.label}</h3>
            {group.rows.map(row => {
              const index = rows.indexOf(row);
              return <div key={row.key} className="flex items-center gap-1 pr-2 rounded-lg">
                <button id={`${listId}-${index}`} type="button" role="option" aria-selected={index === active}
                onClick={() => navigate(row.path)} onMouseMove={() => setActive(index)}
                className={`flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-[#1C2336] ${index === active ? "bg-indigo-50 dark:bg-indigo-400/15" : ""}`}>
                <ProfileAvatar {...row.owner} name={publicText(row.owner.name)} className="size-8 text-xs" />
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{publicText(row.title)}</span>
                  <span className="block truncate text-xs text-slate-600 dark:text-slate-400">{publicText(row.detail)}{row.key.startsWith("own:") ? ` · ${labelFor(row.kind)}` : ""}</span></span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-slate-400" />
                </button>
                {row.like && <LikeButton {...row.like} />}
              </div>;
            })}
          </section>)}
        </div>
        {own.length > 24 && <button type="button" onClick={openLibrary} className="min-h-11 w-full text-sm font-semibold text-indigo-700 dark:text-indigo-300">View all in library</button>}
        {showPublicLoading && <SearchResultsSkeleton label="Searching" />}
        {!showLoading && (
          !rows.length && !error && !libraryError && <p role="status" className="p-5 text-center text-sm text-slate-600 dark:text-slate-400">{term ? "No matches found. Try a different search." : "Search by title, tag or display name."}</p>)}
        {(error || libraryError) && <p role="alert" className="p-3 text-sm text-red-700 dark:text-red-300">Some results could not load. <button type="button" onClick={() => setRetry(value => value + 1)} className="font-semibold underline">Try again</button></p>}
        {!loading && !error && total > results.length && global && <button type="button" onClick={() => setOffset(results.length)} className="min-h-11 w-full rounded-xl text-sm font-semibold text-indigo-700 hover:bg-slate-100 dark:text-indigo-300 dark:hover:bg-[#1C2336]">Load more public results</button>}
      </div>
    </div>}
  </div>;
}

function SearchResultsSkeleton({ label }: { label: string }) {
  return <SkeletonFrame label={label} className="pb-2">
    <div className="px-3 py-2">
      <Skeleton className="h-4 w-24" />
    </div>
    {Array.from({ length: 6 }, (_, index) => <div key={index} className="flex items-center gap-1 pr-2 rounded-lg">
      <div className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-lg px-3 py-2">
        <Skeleton variant="circle" className="size-8" />
        <div className="min-w-0 flex-1">
          <Skeleton className="h-5 w-3/4" />
          <Skeleton className="mt-1 h-4 w-1/2" />
        </div>
        <Skeleton className="size-4" />
      </div>
      <Skeleton variant="rect" className="h-10 w-14" />
    </div>)}</SkeletonFrame>;
}
