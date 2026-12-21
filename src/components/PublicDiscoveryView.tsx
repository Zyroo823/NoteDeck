import { notify } from "@/src/components/UiFeedback";
import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState } from "react";
import { Bookmark, Check, ChevronRight, Globe, Star, Layers, ClipboardCheck, ClipboardList } from "lucide-react";
import { materialKinds, materialLabels, type DiscoveryResult, type LikeState, type MaterialKind, type PublicMaterialDetail, type PublicProfilePage, type SaveState } from "../types/discovery";
import { ProfileAvatar } from "./ProfileAvatar";
import { publicText } from "../lib/publicText";
import { publicPath } from "./LibrarySearch";
import { LikeButton, likeChangedEvent } from "./LikeButton";
import { PublicContentReport } from "./PublicContentReport";
import { assessmentPath } from "../lib/assessmentRoutes";

const panel = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]";
const profileHeader = "flex items-start gap-4";
const materialList = "overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]";
const materialRow = "flex items-center gap-2 border-b border-slate-200 pr-3 last:border-0 dark:border-slate-800";
const materialRowContent = "flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3";
const icons = { flashcards: Layers, practice: ClipboardCheck, mock: ClipboardList };
const itemLabel = (kind: MaterialKind, count: number) => `${count} ${kind === "flashcards" ? "card" : "question"}${count === 1 ? "" : "s"}`;
function SaveMaterial({ material, onNavigate }: { material: PublicMaterialDetail; onNavigate: (path: string) => void }) {
  const [state, setState] = useState<SaveState>(material);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/discovery/materials/${material.kind}/${encodeURIComponent(material.id)}/save`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not save this set.");
      setState(data);
      notify("Saved to your library.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save this set."); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2">
    <div className="flex flex-wrap items-center gap-3">
      {state.canSave && (state.savedSetId ? <>
        <span role="status" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold dark:border-slate-700"><Check className="size-4 text-indigo-700 dark:text-indigo-300" aria-hidden="true" /> Already in your library</span>
        <button type="button" onClick={() => onNavigate(assessmentPath(state.savedSetId!, material.kind === "practice" ? "test" : material.kind === "mock" ? "mock" : undefined))}
          className="min-h-11 text-sm font-semibold text-indigo-700 hover:underline dark:text-indigo-300">Open copy</button>
      </> : <button type="button" onClick={() => void save()} disabled={busy}
        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-60">
        <Bookmark className="size-4" aria-hidden="true" />{busy ? "Saving…" : "Save to my library"}
      </button>)}
      <span className="flex items-center gap-1.5 text-sm text-slate-600 tabular-nums dark:text-slate-400">{!state.canSave && <Bookmark className="size-4" aria-hidden="true" />}{state.saveCount} {state.saveCount === 1 ? "save" : "saves"}</span>
    </div>
    {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
  </div>;
}

export function PublicDiscoveryView({ kind, id, onNavigate }: {
  kind: DiscoveryResult["kind"]; id: string; onNavigate: (path: string) => void;
}) {
  return kind === "users" ? <PublicProfileView id={id} onNavigate={onNavigate} /> : <PublicMaterialView kind={kind} id={id} onNavigate={onNavigate} />;
}

function PublicMaterialView({ kind, id, onNavigate }: { kind: MaterialKind; id: string; onNavigate: (path: string) => void }) {
  const [data, setData] = useState<PublicMaterialDetail>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const url = `/api/discovery/materials/${kind}/${id}`;
    setError("");
    fetch(url, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(response.status === 404 ? "This public material or profile is unavailable." : "Could not load this page.");
      const next = await response.json() as PublicMaterialDetail;
      if (!controller.signal.aborted) setData(next);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [kind, id, retry]);

  const showLoading = useSkeletonLoading(!data && !error);
  if (showLoading) return <PublicMaterialSkeleton kind={kind} />;
  if (error) return <SectionError message={error} retry={() => { setError(""); setRetry(value => value + 1); }} />;
  if (!data) return null;

  return <section className="skeleton-content mx-auto max-w-3xl space-y-5">
    <header className="space-y-3">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-400"><Globe className="size-4" aria-hidden="true" /> Public {materialLabels[data.kind]} · Read-only</p>
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 wrap-anywhere text-2xl font-bold">{publicText(data.title)}</h1>
        <div className="flex items-center gap-2"><LikeButton id={data.id} kind={data.kind} state={data} /><PublicContentReport kind={data.kind} id={data.id} reported={data.reported} /></div>
      </div>
      <button type="button" onClick={() => onNavigate(publicPath("users", data.owner.id))} className="flex min-h-11 items-center gap-2 text-left text-sm hover:underline">
        <ProfileAvatar {...data.owner} name={publicText(data.owner.name)} className="size-8 text-xs" />
        <span className="font-semibold wrap-anywhere">{publicText(data.owner.name)}</span>
      </button>
      {data.description && <p className="whitespace-pre-wrap wrap-anywhere text-sm">{publicText(data.description)}</p>}
      {data.tags.length > 0 && <div className="flex flex-wrap gap-2">{data.tags.map(tag => <span key={tag} className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium dark:bg-[#1C2336]">{publicText(tag)}</span>)}</div>}
      <p className="text-sm text-slate-600 dark:text-slate-400">{itemLabel(data.kind, data.itemCount)}</p>
      <SaveMaterial material={data} onNavigate={onNavigate} />
    </header>
    {data.cards?.map((card, index) => <article key={index} className={panel}>
      <h2 className="wrap-anywhere font-semibold">{publicText(card.term)}</h2>
      <p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm text-slate-700 dark:text-slate-300">{publicText(card.definition)}</p>
    </article>)}
    {data.questions?.map((question, index) => <article key={index} className={panel}>
      <h2 className="wrap-anywhere font-semibold">{index + 1}. {publicText(question.prompt)}</h2>
      <ul className="mt-3 space-y-2">{question.choices.map((choice, choiceIndex) =>
        <li key={choiceIndex} className="rounded-xl border border-slate-200 px-3 py-2 text-sm wrap-anywhere dark:border-slate-700">{publicText(choice)}</li>)}</ul>
    </article>)}
  </section>;
}

function SectionError({ message, retry }: { message: string; retry: () => void }) {
  return <div className={panel}><p role="alert">{message}</p><button type="button" onClick={retry} className="mt-3 min-h-11 text-sm font-semibold text-indigo-700 dark:text-indigo-300">Try again</button></div>;
}

function useProfileSection<T>(id: string, section: "header" | "materials") {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch("/api/discovery/users/" + encodeURIComponent(id) + "?section=" + section, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error(response.status === 404 ? "This public profile is unavailable." : "Could not load this section.");
        const next = await response.json() as T;
        if (!controller.signal.aborted) setData(next);
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load this section.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [id, section, retry]);
  const showLoading = useSkeletonLoading(loading);
  return { data, setData, error, showLoading, retry: () => { setError(""); setLoading(true); setRetry(n => n + 1); } };
}

function PublicProfileView({ id, onNavigate }: { id: string; onNavigate: (path: string) => void }) {
  const header = useProfileSection<Omit<PublicProfilePage, "materials"> & { materialCounts?: Partial<Record<MaterialKind, number>> }>(id, "header");
  const materialSection = useProfileSection<Pick<PublicProfilePage, "materials">>(id, "materials");
  const setMaterials = materialSection.setData;
  useEffect(() => {
    function updateLikes(event: Event) {
      const update = (event as CustomEvent<{ id: string; kind: MaterialKind; state: LikeState }>).detail;
      setMaterials(previous => previous && ({ materials: previous.materials.map(item => item.id === update.id && item.kind === update.kind ? { ...item, ...update.state } : item) }));
    }
    window.addEventListener(likeChangedEvent, updateLikes);
    return () => window.removeEventListener(likeChangedEvent, updateLikes);
  }, [setMaterials]);
  const totalLikes = materialSection.data?.materials.reduce((sum, item) => sum + item.likeCount, 0) ?? header.data?.totalLikes ?? 0;
  return <section className="space-y-5">
    {header.showLoading ? <PublicProfileHeaderSkeleton /> : header.error ? <SectionError message={header.error} retry={header.retry} /> : header.data && <header className={profileHeader + " skeleton-content"}>
      <ProfileAvatar {...header.data!.profile} name={publicText(header.data!.profile.name)} className="size-16 text-2xl" />
      <div className="min-w-0 flex-1"><h1 className="wrap-anywhere text-2xl font-bold">{publicText(header.data!.profile.name)}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5"><Star className="size-4" aria-hidden="true" />{totalLikes} {totalLikes === 1 ? "like" : "likes"} received</span>
          {!Number.isNaN(Date.parse(header.data!.joinedAt)) && <span>Joined <time dateTime={header.data!.joinedAt}>{new Date(header.data!.joinedAt).toLocaleDateString(undefined, { month: "long", year: "numeric", day: "numeric" })}</time></span>}
        </div></div>
      <PublicContentReport kind="users" id={header.data!.profile.id} reported={header.data!.reported} />
    </header>}
    {materialSection.showLoading ? <PublicProfileMaterialsSkeleton counts={header.data?.materialCounts} /> : materialSection.error ? <SectionError message={materialSection.error} retry={materialSection.retry} /> : materialSection.data && <>
      {(["flashcards", "practice", "mock"] as const).map(type => {
      const items = materialSection.data!.materials.filter(item => item.kind === type);
      const Icon = icons[type];
      if (!items.length) return null;
      return <section key={type} className="skeleton-content space-y-2">
        <h2 className="font-semibold">{materialLabels[type]}</h2>
        <div className={materialList}>
          {items.map(item => <div key={item.id} className={materialRow}>
            <button type="button" onClick={() => onNavigate(publicPath(item.kind, item.id))}
            className={materialRowContent + " text-left hover:bg-slate-100 dark:hover:bg-[#1C2336]"}>
            <Icon className="size-5 shrink-0 text-[#5B6CFA]" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block wrap-anywhere font-semibold">{publicText(item.title)}</span>
              <span className="text-xs text-slate-600 dark:text-slate-400">{itemLabel(type, item.itemCount)}</span></span>
            <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button><LikeButton id={item.id} kind={item.kind} state={item} />
          </div>)}
        </div>
      </section>;
    })}
    {!materialSection.data!.materials.length && <p className="skeleton-content text-sm text-slate-600 dark:text-slate-400">No public study material yet.</p>}

    </>}
  </section>;
}
function PublicProfileHeaderSkeleton() {
  return <SkeletonFrame label="Loading public profile" className={profileHeader}>
    <Skeleton variant="circle" className="size-16" />
    <div className="min-w-0 flex-1">
      <Skeleton className="h-8 w-40 max-w-full" />
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        <Skeleton className="h-5 w-28" />
        <Skeleton className="h-5 w-40" />
      </div>
    </div>
    <Skeleton variant="rect" className="size-11" />
  </SkeletonFrame>;
}
function PublicProfileMaterialsSkeleton({ counts }: { counts?: Partial<Record<MaterialKind, number>> }) {
  const types = counts ? materialKinds.filter(kind => (counts[kind] ?? 0) > 0) : [];
  if (!types.length) return <SkeletonFrame label="Loading public study material"><Skeleton className="h-5 w-52 max-w-full" /></SkeletonFrame>;
  return <SkeletonFrame label="Loading public study material" className="space-y-5">
    {types.map(kind => <section key={kind} className="space-y-2">
      <Skeleton className="h-6 w-32" />
      <div className={materialList}>
        {Array.from({ length: Math.min(counts?.[kind] ?? 0, 20) }, (_, index) => <div key={index} className={materialRow}>
          <div className={materialRowContent}>
            <Skeleton className="size-5" />
            <div className="min-w-0 flex-1"><Skeleton className="h-6 w-3/4" /><Skeleton className="h-4 w-20" /></div>
            <Skeleton className="size-4" />
          </div>
          <Skeleton variant="rect" className="h-10 w-14" />
        </div>)}
      </div>
    </section>)}
  </SkeletonFrame>;
}
function PublicMaterialSkeleton({ kind }: { kind: MaterialKind }) {
  return <SkeletonFrame label="Loading public material" className="mx-auto max-w-3xl space-y-5">
    <header className="space-y-3">
      <Skeleton className="h-5 w-48" />
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-8 w-2/3" />
        <Skeleton variant="rect" className="h-11 w-28" />
      </div>
      <div className="flex min-h-11 items-center gap-2">
        <Skeleton variant="circle" className="size-8" />
        <Skeleton className="h-5 w-24" />
      </div>
      <Skeleton className="h-5 w-20" />
      <Skeleton variant="rect" className="h-11 w-44" />
    </header>
    {Array.from({ length: 4 }, (_, index) => <article key={index} className={panel}>
      <Skeleton className="h-6 w-3/4" />{kind === "flashcards" ? <Skeleton className="mt-2 h-5 w-4/5" /> : <div className="mt-3 space-y-2">
        {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} variant="rect" className="h-[38px] w-full" />)}</div>}</article>)}</SkeletonFrame>;
}
