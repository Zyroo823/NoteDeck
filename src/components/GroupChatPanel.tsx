import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Flag, LockKeyhole, MessageSquare, Send, Trash2 } from "lucide-react";
import { ProfileAvatar } from "./ProfileAvatar";
import { ConfirmDialog } from "./ConfirmDialog";
import { GROUP_MESSAGE_LIMIT } from "../lib/groupChat";
import type { GroupMessage, GroupMessagePage } from "../types/api";

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const muted = "text-xs text-slate-600 dark:text-slate-400";
const iconButton = "inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-200 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-[#1C2336]";

export function GroupChatPanel({ url, active, userId, isOwner, memberCount }: {
  url: string; active: boolean; userId: string; isOwner: boolean; memberCount: number;
}) {
  const [messages, setMessages] = useState<GroupMessage[]>();
  const [history, setHistory] = useState<string[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [confirmation, setConfirmation] = useState<{ message: GroupMessage; action: "delete" | "report" }>();
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const pendingSend = useRef<{ id: string; text: string } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const before = history.at(-1);
  const pageQuery = before ? `?before=${encodeURIComponent(before)}` : "";

  function navigateHistory(cursors: string[]) {
    revision.current++;
    follow.current = true;
    setMessages(undefined);
    setOlderCursor(null);
    setHistory(cursors);
    setPollError("");
  }

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let fetching = false;
    async function refresh() {
      if (fetching || request.current || document.hidden) return;
      fetching = true;
      const started = revision.current;
      try {
        const res = await fetch(url + pageQuery, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]) });
        if (controller.signal.aborted || started !== revision.current) return;
        if (res.status === 401 || res.status === 404) {
          setMessages([]);
          setOlderCursor(null);
          setDenied(true);
          throw new Error("You no longer have access to this group chat.");
        }
        if (res.status === 409 && before) {
          navigateHistory([]);
          setNotice("Chat history changed. Showing the latest messages.");
          return;
        }
        if (!res.ok) throw new Error("Could not refresh messages. Retrying automatically.");
        const data = await res.json() as GroupMessagePage;
        if (!controller.signal.aborted && started === revision.current) {
          setMessages(data.messages);
          setOlderCursor(data.olderCursor);
          setDenied(false);
          setPollError("");
        }
      } catch (err) {
        if (!controller.signal.aborted && started === revision.current) setPollError(err instanceof Error ? err.message : "Could not refresh messages.");
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const interval = window.setInterval(() => void refresh(), 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, url, pageQuery, before]);

  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    const box = viewport.current;
    if (active && box && follow.current) box.scrollTop = box.scrollHeight;
  }, [active, messages]);

  async function mutate(path: string, method: "POST" | "DELETE", payload?: object) {
    if (request.current || denied) return false;
    const controller = new AbortController();
    request.current = controller;
    revision.current++;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch(path + (payload ? "" : pageQuery), { method, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        ...(payload ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) } : {}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not complete this chat action. Try again.");
      if (controller.signal.aborted) return false;
      setMessages(data.messages);
      setOlderCursor(data.olderCursor);
      if (payload) setHistory([]);
      return true;
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not complete this chat action.");
      return false;
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (request.current === controller) request.current = null;
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || request.current || denied) return;
    if (pendingSend.current?.text !== text) pendingSend.current = { id: crypto.randomUUID(), text };
    follow.current = true;
    if (await mutate(url, "POST", pendingSend.current)) {
      pendingSend.current = null;
      setDraft("");
      composer.current?.focus();
    }
  }

  async function confirm() {
    if (!confirmation) return;
    const { message, action } = confirmation;
    if (await mutate(`${url}/${message.id}${action === "report" ? "/report" : ""}`, action === "delete" ? "DELETE" : "POST")) {
      setNotice(action === "report" ? "Message reported to NoteDeck administrators." : "Message removed.");
      setConfirmation(undefined);
    } else setConfirmation(undefined);
  }

  return <section hidden={!active} aria-labelledby="group-chat-heading" className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]">
    <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><MessageSquare className="size-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <h2 id="group-chat-heading" className="font-semibold">Group chat</h2>
        <p className={muted}>{memberCount} {memberCount === 1 ? "member" : "members"}</p>
      </div>
      <span className={`flex items-center gap-1.5 ${muted}`}><LockKeyhole className="size-4" aria-hidden="true" /> Members only</span>
    </header>
    {!denied && (olderCursor || before) && <nav aria-label="Chat history" className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 dark:border-slate-800 sm:px-5">
      <button type="button" disabled={busy || !olderCursor} onClick={() => { if (olderCursor) navigateHistory([...history, olderCursor]); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-[#1C2336]">
        <ChevronUp aria-hidden="true" className="size-4" /> Older messages
      </button>
      {before && <div className="flex flex-wrap gap-1">
        <button type="button" disabled={busy} onClick={() => navigateHistory(history.slice(0, -1))} className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-[#1C2336]">Newer <ChevronDown aria-hidden="true" className="size-4" /></button>
        <button type="button" disabled={busy} onClick={() => navigateHistory([])} className="min-h-10 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-[#1C2336]">Latest</button>
      </div>}
    </nav>}
    <div ref={viewport} role="log" aria-label="Group messages" tabIndex={0}
      onScroll={event => { const box = event.currentTarget; follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 100; }}
      className="h-[min(52dvh,34rem)] min-h-64 space-y-4 overflow-y-auto overscroll-contain bg-slate-50/70 px-3 py-5 sm:px-5 dark:bg-[#0B0E17]">
      {messages === undefined && !pollError && <p role="status" className={`text-center ${muted}`}>Loading messages…</p>}
      {messages?.length === 0 && !denied && !before && <div className="grid min-h-full place-content-center gap-2 px-3 text-center">
        <MessageSquare className="mx-auto size-9 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
        <h3 className="text-sm font-semibold">Start the conversation</h3>
        <p className={muted}>Ask a question or share what you’re studying.</p>
      </div>}
      {messages?.map((message, index) => {
        const own = message.senderId === userId;
        const day = dayFormat.format(new Date(message.createdAt));
        const showDay = index === 0 || day !== dayFormat.format(new Date(messages[index - 1].createdAt));
        return <div key={message.id}>
          {showDay && <div className={`mb-5 flex items-center gap-3 ${muted}`}><span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />{day}<span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" /></div>}
          <div className={`flex items-start gap-2.5 ${own ? "flex-row-reverse" : ""}`}>
            <ProfileAvatar name={message.senderName} avatarId={message.avatarId} frameId={message.frameId} avatarUrl={message.avatarUrl} className="size-9 text-sm" />
            <div className={`flex min-w-0 max-w-[83%] flex-col ${own ? "items-end" : "items-start"}`}>
              <div className={`mb-1 flex flex-wrap items-center gap-x-2 ${own ? "justify-end" : ""}`}>
                <span className="wrap-anywhere text-xs font-semibold">{own ? "You" : message.senderName}</span>
                <time className={muted} dateTime={message.createdAt}>{timeFormat.format(new Date(message.createdAt))}</time>
              </div>
              <div className={`flex min-w-0 items-start gap-1 ${own ? "flex-row-reverse" : ""}`}>
              <p className={`min-w-0 wrap-anywhere whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${own ? "rounded-tr-sm bg-[#494bd2] text-white" : "rounded-tl-sm border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]"}`}>{message.text}</p>
              <div className="flex shrink-0 flex-col items-center sm:flex-row">
                {!own && <button type="button" className={iconButton} disabled={busy || message.reported}
                  aria-label={message.reported ? "Message reported" : `Report message from ${message.senderName}`} title={message.reported ? "Reported" : "Report message"}
                  onClick={() => setConfirmation({ message, action: "report" })}><Flag aria-hidden="true" className="size-4" fill={message.reported ? "currentColor" : "none"} /></button>}
                {(own || isOwner) && <button type="button" className={iconButton} disabled={busy} title="Remove message" aria-label={`Remove message from ${message.senderName}`}
                  onClick={() => setConfirmation({ message, action: "delete" })}><Trash2 aria-hidden="true" className="size-4" /></button>}
              </div>
              </div>
            </div>
          </div>
        </div>;
      })}
    </div>
    <form onSubmit={event => void send(event)} className="space-y-2 border-t border-slate-200 p-3 sm:p-4 dark:border-slate-800">
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {pollError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{pollError}</p>}
      {notice && <p role="status" className={muted}>{notice}</p>}
      <div className="flex items-end gap-2">
        <textarea ref={composer} aria-label="Message" placeholder="Message your study group…" rows={2} maxLength={GROUP_MESSAGE_LIMIT}
          value={draft} disabled={busy || denied} onChange={event => setDraft(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(event); } }}
          className="min-h-12 min-w-0 flex-1 resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm dark:border-slate-700 dark:bg-[#0B0E17]" />
        <button type="submit" disabled={busy || denied || !draft.trim()} aria-label="Send message" className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#494bd2] px-3.5 font-semibold text-white hover:bg-[#3739aa] disabled:opacity-50 sm:px-4"><Send className="size-4" aria-hidden="true" /><span className="hidden text-sm sm:inline">Send</span></button>
      </div>
      <div className={`flex flex-wrap justify-between gap-2 ${muted}`}><span>Keep chat respectful.</span><span className="font-mono-nums">{draft.length}/{GROUP_MESSAGE_LIMIT}</span></div>
    </form>
    <ConfirmDialog open={Boolean(confirmation)} loading={busy} title={confirmation?.action === "report" ? "Report message?" : "Remove message?"}
      message={confirmation?.action === "report" ? "NoteDeck administrators will be able to review this message. Your report is private." : "This message will be removed from the group chat for everyone."}
      confirmLabel={confirmation?.action === "report" ? "Report message" : "Remove message"} loadingLabel="Please wait…"
      onCancel={() => setConfirmation(undefined)} onConfirm={() => void confirm()} />
  </section>;
}
