import { useEffect, useState } from "react";
import { CheckCircle2, TriangleAlert, WifiOff, X } from "lucide-react";

type Toast = { message: string; error: boolean };
export function notify(message: string, error = false) {
  window.dispatchEvent(new CustomEvent<Toast>("notedeck-toast", { detail: { message, error } }));
}

export function UiFeedback() {
  const [toast, setToast] = useState<Toast>();
  const [offline, setOffline] = useState(!navigator.onLine);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    function receive(event: Event) {
      setToast((event as CustomEvent<Toast>).detail);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setToast(undefined), 6000);
    }
    const network = (navigator as Navigator & { connection?: EventTarget & { effectiveType?: string } }).connection;
    function connection() {
      setOffline(!navigator.onLine);
      setSlow(network?.effectiveType === "slow-2g" || network?.effectiveType === "2g");
    }
    connection();
    network?.addEventListener("change", connection);
    window.addEventListener("notedeck-toast", receive);
    window.addEventListener("online", connection);
    window.addEventListener("offline", connection);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("notedeck-toast", receive);
      network?.removeEventListener("change", connection);
      window.removeEventListener("online", connection);
      window.removeEventListener("offline", connection);
    };
  }, []);
  const Icon = toast?.error ? TriangleAlert : CheckCircle2;
  return <>
    {(offline || slow) && <div role="status" className="fixed inset-x-3 top-2 z-[100] mx-auto flex max-w-md items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 shadow-lg dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100"><WifiOff aria-hidden="true" className="size-5 shrink-0" /> {offline ? "You’re offline. Check your connection and try again when you reconnect." : "Your connection is slow. Loading may take a little longer."}</div>}
    {toast && <div className="fixed inset-x-3 bottom-20 z-[100] ml-auto flex max-w-sm items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm text-slate-900 shadow-lg md:bottom-5 md:right-5 dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100">
      <Icon aria-hidden="true" className={`size-5 shrink-0 ${toast.error ? "text-red-700 dark:text-red-300" : "text-indigo-700 dark:text-indigo-300"}`} />
      <p role={toast.error ? "alert" : "status"} className="flex-1 break-words">{toast.message}</p>
      <button type="button" aria-label="Dismiss notification" onClick={() => setToast(undefined)} className="grid size-11 shrink-0 place-items-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X aria-hidden="true" className="size-4" /></button>
    </div>}
  </>;
}
