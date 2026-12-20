import { useRef, useState, type FormEvent } from "react";
import { Ellipsis, Flag } from "lucide-react";
import { reportReasons, type ReportReason, type ReportTarget } from "../types/discovery";

export function PublicContentReport({ kind, id, reported: initial }: { kind: ReportTarget; id: string; reported: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [reported, setReported] = useState(initial);
  const [reason, setReason] = useState<ReportReason | "">("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function close() { dialog.current?.close(); menu.current?.querySelector("summary")?.focus(); }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!reason || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/discovery/reports/${kind}/${encodeURIComponent(id)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, note }),
      });
      const data = await response.json();
      if (!response.ok && response.status !== 409) throw new Error(data.error ?? "Could not submit your report.");
      setReported(true);
      close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not submit your report.");
    } finally { setBusy(false); }
  }

  return <div className="shrink-0">
    <details ref={menu} className="relative" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
      onKeyDown={event => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); } }}>
      <summary aria-label="More options" className="grid size-11 cursor-pointer list-none place-items-center rounded-xl border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-[#1C2336] [&::-webkit-details-marker]:hidden">
        <Ellipsis className="size-5" aria-hidden="true" />
      </summary>
      <div className="absolute right-0 z-20 mt-1 min-w-44 rounded-xl border border-slate-200 bg-white p-1 shadow-md dark:border-slate-700 dark:bg-[#141926]">
        <button type="button" disabled={reported} onClick={() => { menu.current!.open = false; dialog.current?.showModal(); }}
          className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium hover:bg-slate-100 disabled:opacity-60 dark:hover:bg-[#1C2336]">
          <Flag className="size-4 shrink-0" aria-hidden="true" />{reported ? "Already reported" : "Report"}
        </button>
      </div>
    </details>
    <dialog ref={dialog} aria-labelledby="public-report-title" onCancel={event => { event.preventDefault(); if (!busy) close(); }}
      className="fixed inset-0 m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 backdrop:bg-black/60 dark:border-slate-800 dark:bg-[#141926] dark:text-slate-100 sm:p-6">
      <form onSubmit={submit} className="space-y-4">
        <h2 id="public-report-title" className="text-lg font-bold">Report {kind === "users" ? "profile" : "study set"}</h2>
        <fieldset className="space-y-1" disabled={busy}>
          <legend className="mb-2 text-sm font-semibold">Why are you reporting this?</legend>
          {reportReasons.map(option => <label key={option} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 text-sm hover:bg-slate-100 dark:hover:bg-[#1C2336]">
            <input type="radio" required name="reason" value={option} checked={reason === option} onChange={() => setReason(option)} className="size-4 accent-indigo-600" />{option}
          </label>)}
        </fieldset>
        <label className="block space-y-1.5 text-sm font-medium">Additional information (optional)
          <textarea rows={3} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} disabled={busy}
            className="block w-full resize-y rounded-xl border border-slate-300 bg-white p-3 text-base dark:border-slate-700 dark:bg-[#0B0E17]" />
        </label>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={close} className="min-h-11 rounded-xl border border-slate-300 px-4 text-sm font-semibold dark:border-slate-700">Cancel</button>
          <button type="submit" disabled={busy || !reason} className="min-h-11 rounded-xl bg-[#494bd2] px-4 text-sm font-semibold text-white hover:bg-[#4B5CE8] disabled:opacity-50">{busy ? "Submitting…" : "Submit report"}</button>
        </div>
      </form>
    </dialog>
    {reported && !initial && <span role="status" className="sr-only">Report submitted.</span>}
  </div>;
}
