import { notify } from "@/src/components/UiFeedback";
import { useEffect, useId, useRef, useState } from "react";
import { Globe, Lock, ChevronDown } from "lucide-react";
import type { LikeState, MaterialKind, Publication } from "../types/discovery";
import { ConfirmDialog } from "./ConfirmDialog";
import { LikeButton } from "./LikeButton";

const empty: Publication = { is_public: false, published_at: null, description: "", tags: [] };
const labels = { flashcards: "Flashcard set", practice: "Practice Test", mock: "Mock Test" };
const field = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-[#0B0E17]";

export function PublishControl({ setId, kind, initial, initialLikes, ready, onSaved }: {
  setId: string; kind: MaterialKind; initial?: Publication; initialLikes?: LikeState; ready: boolean; onSaved: (publication: Publication, likes?: LikeState) => void;
}) {
  const [saved, setSaved] = useState(initial ?? empty);
  const [description, setDescription] = useState(saved.description);
  const [tags, setTags] = useState(saved.tags.join(", "));
  const [confirm, setConfirm] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const details = useRef<HTMLDetailsElement>(null);
  const id = useId();
  const label = labels[kind];
  const Icon = saved.is_public ? Globe : Lock;
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (details.current?.open && !details.current.contains(event.target as Node) && !document.querySelector("dialog[open]")) details.current.open = false;
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, []);

  async function save(isPublic: boolean) {
    setSaving(true);
    setError("");
    try {
      const nextTags = tags.split(",").map(tag => tag.trim()).filter(Boolean);
      const response = await fetch(`/api/sets/${encodeURIComponent(setId)}/publication/${kind}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_public: isPublic, description, tags: nextTags }),
      });
      const data = await response.json() as { publication?: Publication; likes?: LikeState; error?: string };
      if (!response.ok || !data.publication) throw new Error(data.error ?? "Could not save visibility.");
      notify(isPublic ? "Study material published." : "Study material is now private.");
      setSaved(data.publication);
      onSaved(data.publication, data.likes);
      setDescription(data.publication.description);
      setTags(data.publication.tags.join(", "));
      if (details.current) details.current.open = false;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save visibility.");
      notify("Could not update visibility. Try again.", true);
    } finally {
      setSaving(false);
      setConfirm(null);
    }
  }

  return <>
    {saved.is_public && ready && <LikeButton id={setId} kind={kind} state={initialLikes ?? { likeCount: 0, liked: false, canLike: false }} />}
    <details ref={details} className="relative" onKeyDown={event => {
      if (event.key === "Escape" && confirm === null) {
        event.preventDefault();
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")?.focus();
      }
    }}>
      <summary aria-label={`Publish ${label}, currently ${saved.is_public ? "public" : "private"}`}
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-[#141926] dark:hover:bg-[#1C2336] [&::-webkit-details-marker]:hidden">
        <Icon aria-hidden="true" className="size-4 text-[#5B6CFA]" /> Publish <span className="text-slate-500 dark:text-slate-400">{saved.is_public ? "Public" : "Private"}</span> <ChevronDown aria-hidden="true" className="size-3.5" />
      </summary>
      <div className="absolute z-20 mt-2 w-80 max-w-[calc(100vw-2rem)] space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-xl max-sm:fixed max-sm:inset-x-4 max-sm:top-24 max-sm:max-h-[calc(100dvh-7rem)] max-sm:w-auto max-sm:overflow-y-auto sm:right-0 dark:border-slate-700 dark:bg-[#141926]">
        <h2 className="font-semibold text-sm">Publish {label}</h2>
        <p className="text-xs text-slate-600 dark:text-slate-400">Public material can be found and viewed by other NoteDeck users.</p>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Visibility">
          {[false, true].map(value => <button type="button" key={String(value)} aria-pressed={saved.is_public === value}
            disabled={saving || (value && !ready && !saved.is_public)}
            onClick={() => { if (value !== saved.is_public) setConfirm(value); }}
            className={`min-h-11 rounded-xl border text-sm font-semibold disabled:opacity-50 ${saved.is_public === value ? "border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-400/15 dark:text-indigo-200" : "border-slate-300 dark:border-slate-700"}`}>
            {value ? "Public" : "Private"}
          </button>)}
        </div>
        {!ready && <p className="text-xs text-slate-600 dark:text-slate-400">Prepare this material before publishing it.</p>}
        <label htmlFor={`${id}-description`} className="block text-xs font-semibold">Description</label>
        <textarea id={`${id}-description`} maxLength={500} rows={3} value={description} onChange={event => setDescription(event.target.value)} className={field} />
        <label htmlFor={`${id}-tags`} className="block text-xs font-semibold">Tags (up to 8, separated by commas)</label>
        <input id={`${id}-tags`} value={tags} maxLength={270} onChange={event => setTags(event.target.value)} className={field} placeholder="biology, cells" />
        {error && <p role="alert" className="text-xs text-red-700 dark:text-red-300">{error}</p>}
        <button type="button" disabled={saving || (saved.is_public && !ready)} onClick={() => void save(saved.is_public)}
          className="min-h-11 w-full rounded-xl bg-[#494bd2] px-3 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-50">
          {saving ? "Saving…" : "Save details"}
        </button>
      </div>
    </details>
    <ConfirmDialog open={confirm !== null} title={confirm ? `Publish ${label}?` : `Unpublish ${label}?`}
      message={confirm ? "Your current and future edits to this material will be visible to other signed-in users. You can make it private anytime." : "This material will be removed from public search and public views."}
      confirmLabel={confirm ? "Publish" : "Unpublish"} tone="standard" loading={saving} loadingLabel="Saving…"
      onCancel={() => setConfirm(null)} onConfirm={() => { if (confirm !== null) void save(confirm); }} />
  </>;
}
