import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useState } from "react";
import { Flag, RefreshCw } from "lucide-react";
import { materialLabels, type AdminContentReport } from "../types/discovery";
import { publicText } from "../lib/publicText";
import { ConfirmDialog } from "./ConfirmDialog";
import { publicPath } from "./LibrarySearch";

const reportsUrl = "/api/admin/public-content-reports";
const button = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-100 disabled:opacity-60 dark:border-slate-700 dark:hover:bg-[#1C2336]";

export function PublicContentReports() {
  const [reports, setReports] = useState<AdminContentReport[]>();
  const [error, setError] = useState("");
  const showLoading = useSkeletonLoading(!reports && !error);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<AdminContentReport>();

  useEffect(() => {
    const controller = new AbortController();
    fetch(reportsUrl, { signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok || !Array.isArray(data.reports)) throw new Error(data.error ?? "Could not load reports.");
      if (!controller.signal.aborted) { setReports(data.reports); setError(""); }
    }).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [refresh]);

  async function review(report: AdminContentReport, action: "dismiss" | "unpublish") {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`${reportsUrl}/${encodeURIComponent(report.id)}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not review report.");
      setReports(data.reports);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not review report."); }
    finally { setSelected(undefined); setBusy(false); }
  }

  return <section aria-labelledby="public-reports-heading" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#141926] sm:p-6">
    <header className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="public-reports-heading" className="flex items-center gap-2 font-semibold"><Flag className="size-4 text-indigo-600 dark:text-indigo-300" aria-hidden="true" /> Public content reports {reports ? `(${reports.length})` : ""}</h2>
      <button type="button" disabled={busy} className={button} onClick={() => { setError(""); setRefresh(value => value + 1); }}><RefreshCw className="size-4" aria-hidden="true" /> Refresh reports</button>
    </header>
    {!showLoading && error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
    {showLoading && <ReportsSkeleton />}
    {!showLoading && reports?.length === 0 && <p className="text-sm text-slate-600 dark:text-slate-400">No public content awaiting review.</p>}
    {!showLoading && reports?.map(report => <article key={report.id} className="skeleton-content space-y-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="wrap-anywhere font-semibold"><a href={publicPath(report.targetType, report.targetId)} className="hover:underline focus-visible:underline">{publicText(report.targetName)}</a></h3>
        <time className="text-xs text-slate-600 dark:text-slate-400" dateTime={report.createdAt}>{new Date(report.createdAt).toLocaleString()}</time>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-400">{report.targetType === "users" ? "Profile" : materialLabels[report.targetType]} · {report.reason}</p>
      {report.note && <p className="whitespace-pre-wrap wrap-anywhere text-sm">{publicText(report.note)}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={busy} className={button} onClick={() => void review(report, "dismiss")}>Dismiss</button>
        {report.targetType !== "users" && <button type="button" disabled={busy} className="min-h-11 rounded-xl border border-red-300 px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40" onClick={() => setSelected(report)}>Unpublish set</button>}
      </div>
    </article>)}
    <ConfirmDialog open={Boolean(selected)} loading={busy} loadingLabel="Unpublishing…" title="Unpublish reported set?" message="The reported set will become private and its open reports will be resolved." confirmLabel="Unpublish set"
      onCancel={() => setSelected(undefined)} onConfirm={() => { if (selected) void review(selected, "unpublish"); }} />
  </section>;
}

function ReportsSkeleton() {
  return <SkeletonFrame label="Loading public content reports"><Skeleton className="h-5 w-60 max-w-full" /></SkeletonFrame>;
}
