import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState } from "react";
import { Flag, RefreshCw } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import { publicText } from "../lib/publicText";
import type { GroupMessageReport } from "../types/api";

const reportsUrl = "/api/admin/group-chat-reports";
const secondary = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-[#1C2336]";

export function GroupChatReports() {
  const [reports, setReports] = useState<GroupMessageReport[]>();
  const [error, setError] = useState("");
  const showLoading = useSkeletonLoading(!reports && !error);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<GroupMessageReport>();

  useEffect(() => {
    const controller = new AbortController();
    void fetch(reportsUrl, { signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.reports)) throw new Error(data.error ?? "Could not load reports.");
      if (!controller.signal.aborted) { setReports(data.reports); setError(""); }
    }).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [refresh]);

  async function review(report: GroupMessageReport, action: "delete" | "dismiss") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${reportsUrl}/${encodeURIComponent(report.groupId)}/${encodeURIComponent(report.messageId)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
        signal: AbortSignal.timeout(20_000),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not review report.");
      setReports(data.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not review report.");
    } finally {
      setSelected(undefined);
      setBusy(false);
    }
  }

  return <section aria-labelledby="chat-reports-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141926] sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="chat-reports-heading" className="flex items-center gap-2 font-semibold"><Flag className="size-4 text-indigo-600 dark:text-indigo-300" aria-hidden="true" /> Group chat reports {reports ? `(${reports.length})` : ""}</h2>
      <button type="button" className={secondary} disabled={busy} onClick={() => { setError(""); setRefresh(value => value + 1); }}><RefreshCw className="size-4" aria-hidden="true" /> Refresh reports</button>
    </div>
    {!showLoading && error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {showLoading && <ReportsSkeleton />}
    {!showLoading && reports?.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">No messages awaiting review.</p>}
    {!showLoading && reports?.map(report => <article key={report.messageId} className="skeleton-content space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400"><span>{publicText(report.groupName)} · {publicText(report.senderName)}</span><span>{report.reportCount} {report.reportCount === 1 ? "report" : "reports"} · <time dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString()}</time></span></div>
      <p className="wrap-anywhere whitespace-pre-wrap text-sm">{publicText(report.text)}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={secondary} onClick={() => void review(report, "dismiss")}>Dismiss report</button>
        <button type="button" disabled={busy} className="min-h-10 rounded-xl border border-red-300 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40" onClick={() => setSelected(report)}>Remove message</button>
      </div>
    </article>)}
    <ConfirmDialog open={Boolean(selected)} loading={busy} title="Remove reported message?" message="The message will be marked as deleted for everyone in the group chat."
      confirmLabel="Remove message" onCancel={() => setSelected(undefined)} onConfirm={() => { if (selected) void review(selected, "delete"); }} />
  </section>;
}

function ReportsSkeleton() {
  return <SkeletonFrame label="Loading group chat reports"><Skeleton className="h-5 w-48 max-w-full" /></SkeletonFrame>;
}
