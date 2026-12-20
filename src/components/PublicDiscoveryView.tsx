import { useEffect, useState } from "react";
import { ChevronRight, Globe, Layers, ClipboardCheck, ClipboardList } from "lucide-react";
import { materialLabels, type DiscoveryResult, type PublicMaterialDetail, type PublicMaterial, type PublicProfile } from "../types/discovery";
import { ProfileAvatar } from "./ProfileAvatar";
import { publicText } from "../lib/publicText";
import { publicPath } from "./LibrarySearch";
import { LikeButton } from "./LikeButton";

const panel = "rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#141926]";
const icons = { flashcards: Layers, practice: ClipboardCheck, mock: ClipboardList };
type ProfilePage = { profile: PublicProfile; materials: PublicMaterial[] };

export function PublicDiscoveryView({ kind, id, onNavigate }: {
  kind: DiscoveryResult["kind"]; id: string; onNavigate: (path: string) => void;
}) {
  const [data, setData] = useState<PublicMaterialDetail | ProfilePage>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const url = kind === "users" ? `/api/discovery/users/${id}` : `/api/discovery/materials/${kind}/${id}`;
    setError("");
    fetch(url, { signal: controller.signal, cache: "no-store" }).then(async response => {
      if (!response.ok) throw new Error(response.status === 404 ? "This public material or profile is unavailable." : "Could not load this page.");
      const next = await response.json() as PublicMaterialDetail | ProfilePage;
      if (!controller.signal.aborted) setData(next);
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [kind, id, retry]);

  if (error) return <div className={panel}><p role="alert">{error}</p>
    <button type="button" onClick={() => setRetry(value => value + 1)} className="mt-3 min-h-11 text-sm font-semibold text-indigo-700 dark:text-indigo-300">Try again</button></div>;
  if (!data) return <p role="status" className="text-sm text-slate-600 dark:text-slate-400">Loading public material…</p>;
  if ("profile" in data) return <section className="space-y-5">
    <header className="flex items-center gap-4">
      <ProfileAvatar {...data.profile} name={publicText(data.profile.name)} className="size-16 text-2xl" />
      <div className="min-w-0"><h1 className="wrap-anywhere text-2xl font-bold">{publicText(data.profile.name)}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">Public study profile</p></div>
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
              <span className="text-xs text-slate-600 dark:text-slate-400">{item.itemCount} {type === "flashcards" ? "cards" : "questions"}</span></span>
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
        <LikeButton id={data.id} kind={data.kind} state={data} />
      </div>
      <button type="button" onClick={() => onNavigate(publicPath("users", data.owner.id))} className="flex min-h-11 items-center gap-2 text-left text-sm hover:underline">
        <ProfileAvatar {...data.owner} name={publicText(data.owner.name)} className="size-8 text-xs" />
        <span className="font-semibold wrap-anywhere">{publicText(data.owner.name)}</span>
      </button>
      {data.description && <p className="whitespace-pre-wrap wrap-anywhere text-sm">{publicText(data.description)}</p>}
      {data.tags.length > 0 && <div className="flex flex-wrap gap-2">{data.tags.map(tag => <span key={tag} className="rounded-full bg-slate-200 px-3 py-1 text-xs font-medium dark:bg-[#1C2336]">{publicText(tag)}</span>)}</div>}
      <p className="text-sm text-slate-600 dark:text-slate-400">{data.itemCount} {data.kind === "flashcards" ? "cards" : "questions"}</p>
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
