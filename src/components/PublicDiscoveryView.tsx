import { ListSkeleton, notify } from "@/src/components/UiFeedback";
import { useEffect, useState } from "react";
import { Bookmark, Check, ChevronRight, Globe, Star, Layers, ClipboardCheck, ClipboardList } from "lucide-react";
import { materialLabels, type DiscoveryResult, type LikeState, type MaterialKind, type PublicMaterialDetail, type PublicProfilePage, type SaveState } from "../types/discovery";
import { ProfileAvatar } from "./ProfileAvatar";
import { publicText } from "../lib/publicText";
import { publicPath } from "./LibrarySearch";
import { LikeButton, likeChangedEvent } from "./LikeButton";
import { PublicContentReport } from "./PublicContentReport";
import { assessmentPath } from "../lib/assessmentRoutes";

const panel = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]";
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
  const [data, setData] = useState<PublicMaterialDetail | PublicProfilePage>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const url = kind === "users" ? `/api/discovery/users/${id}` : `/api/discovery/materials/${kind}/${id}`;
    setError("");
    fetch(url, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(response.status === 404 ? "This public material or profile is unavailable." : "Could not load this page.");
      const next = await response.json() as PublicMaterialDetail | PublicProfilePage;
      if (!controller.signal.aborted) setData(next);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [kind, id, retry]);

  useEffect(() => {
    if (kind !== "users") return;
    function updateLikes(event: Event) {
      const update = (event as CustomEvent<{ id: string; kind: MaterialKind; state: LikeState }>).detail;
      setData(previous => {
        if (!previous || !("profile" in previous)) return previous;
        const materials = previous.materials.map(item => item.id === update.id && item.kind === update.kind ? { ...item, ...update.state } : item);
        return { ...previous, materials, totalLikes: materials.reduce((sum, item) => sum + item.likeCount, 0) };
      });
    }
    window.addEventListener(likeChangedEvent, updateLikes);
    return () => window.removeEventListener(likeChangedEvent, updateLikes);
  }, [kind]);

  if (error) return <div className={panel}><p role="alert">{error}</p>
    <button type="button" onClick={() => setRetry(value => value + 1)} className="mt-3 min-h-11 text-sm font-semibold text-indigo-700 dark:text-indigo-300">Try again</button></div>;
  if (!data) return <ListSkeleton label="Loading public material…" />;
  if ("profile" in data) return <section className="space-y-5">
    <header className="flex items-start gap-4">
      <ProfileAvatar {...data.profile} name={publicText(data.profile.name)} className="size-16 text-2xl" />
      <div className="min-w-0 flex-1"><h1 className="wrap-anywhere text-2xl font-bold">{publicText(data.profile.name)}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5"><Star className="size-4" aria-hidden="true" />{data.totalLikes} {data.totalLikes === 1 ? "like" : "likes"} received</span>
          {!Number.isNaN(Date.parse(data.joinedAt)) && <span>Joined <time dateTime={data.joinedAt}>{new Date(data.joinedAt).toLocaleDateString(undefined, { month: "long", year: "numeric", day: "numeric" })}</time></span>}
        </div></div>
      <PublicContentReport kind="users" id={data.profile.id} reported={data.reported} />
    </header>
    {(["flashcards", "practice", "mock"] as const).map(type => {
      const items = data.materials.filter(item => item.kind === type);
      const Icon = icons[type];
      if (!items.length) return null;
      return <section key={type} className="space-y-2">
        <h2 className="font-semibold">{materialLabels[type]}</h2>
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]">
          {items.map(item => <div key={item.id} className="flex items-center gap-2 border-b border-slate-200 pr-3 last:border-0 dark:border-slate-800">
            <button type="button" onClick={() => onNavigate(publicPath(item.kind, item.id))}
            className="flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left hover:bg-slate-100 dark:hover:bg-[#1C2336]">
            <Icon className="size-5 shrink-0 text-[#5B6CFA]" aria-hidden="true" />
            <span className="min-w-0 flex-1"><span className="block wrap-anywhere font-semibold">{publicText(item.title)}</span>
              <span className="text-xs text-slate-600 dark:text-slate-400">{itemLabel(type, item.itemCount)}</span></span>
            <ChevronRight className="size-4 shrink-0 text-slate-400" aria-hidden="true" />
            </button><LikeButton id={item.id} kind={item.kind} state={item} />
          </div>)}
        </div>
      </section>;
    })}
    {!data.materials.length && <p className="text-sm text-slate-600 dark:text-slate-400">No public study material yet.</p>}
  </section>;

  return <section className="mx-auto max-w-3xl space-y-5">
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
