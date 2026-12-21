import { notify } from "@/src/components/UiFeedback";
import { Skeleton, SkeletonFrame, useSkeletonLoading } from "./Skeleton";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ChevronDown, ChevronUp, LockKeyhole, MessageSquare, Pin, Send, X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { ProfileAvatar } from "./ProfileAvatar";
import { ConfirmDialog } from "./ConfirmDialog";
import { MessageActionSheet, MessageActionTarget, type ChatAction } from "./GroupMessageActions";
import { GROUP_MESSAGE_LIMIT, type GroupReactionEmoji } from "../lib/groupChat";
import { publicText } from "../lib/publicText";
import type { GroupMessage, GroupMessagePage, GroupMessageQuote } from "../types/api";

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const muted = "text-xs text-slate-600 dark:text-slate-400";
const smallButton = "inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-[#1C2336]";
const inputStyle = "min-w-0 w-full resize-none rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#0B0E17] dark:text-slate-100";

export function GroupChatPanel({ url, active, userId, isOwner, memberCount }: {
  url: string; active: boolean; userId: string; isOwner: boolean; memberCount: number;
}) {
  const [page, setPage] = useState<GroupMessagePage>();
  const [draft, setDraft] = useState("");
  const [reply, setReply] = useState<GroupMessageQuote>();
  const [editing, setEditing] = useState<{ id: string; text: string }>();
  const [sheetId, setSheetId] = useState<string>();
  const [pinnedOpen, setPinnedOpen] = useState(false);
  const [highlight, setHighlight] = useState<string>();
  const [newCount, setNewCount] = useState(0);
  const [showBottom, setShowBottom] = useState(false);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [retry, setRetry] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [confirmation, setConfirmation] = useState<{ message: GroupMessage; action: "delete" | "report" }>();
  const pageRef = useRef<GroupMessagePage | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const revision = useRef(0);
  const pendingSend = useRef<{ id: string; text: string; replyToId?: string } | null>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const jumpTo = useRef<string | undefined>(undefined);
  const scrollAnchor = useRef<{ height: number; top: number } | undefined>(undefined);
  const typingAt = useRef(0);
  const typingStop = useRef<number | undefined>(undefined);
  const reduced = useReducedMotion() || document.documentElement.dataset.reduceMotion === "true";
  const messages = page?.messages;
  const showLoading = useSkeletonLoading(active && messages === undefined && !pollError && !denied);
  const olderCursor = page?.olderCursor;

  function applyPage(data: GroupMessagePage, countNew = true) {
    const previous = pageRef.current?.messages;
    if (countNew && previous && !follow.current) {
      const last = previous.at(-1);
      const lastIndex = last ? data.messages.findIndex(message => message.id === last.id) : -1;
      const added = (last && lastIndex < 0 ? [] : data.messages.slice(lastIndex + 1))
        .filter(message => message.senderId !== userId && !message.deletedAt).length;
      if (added) setNewCount(count => count + added);
    }
    pageRef.current = data;
    setPage(data);
  }

  function pageQuery() {
    const first = pageRef.current?.messages[0]?.id;
    return first ? `?from=${encodeURIComponent(first)}` : "";
  }

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let fetching = false;
    let etag: string | null = null;
    let etagRevision = revision.current;
    let idle = false;
    let lastRequest = 0;
    async function refresh() {
      if (fetching || request.current || document.hidden) return;
      fetching = true;
      const started = revision.current;
      lastRequest = Date.now();
      if (etagRevision !== started) { etag = null; etagRevision = started; }
      try {
        const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]);
        let res = await fetch(url + pageQuery(), { signal, headers: etag ? { "If-None-Match": etag } : undefined });
        if (res.status === 409) res = await fetch(url, { signal });
        if (controller.signal.aborted || started !== revision.current) return;
        if (res.status === 304) { idle = true; setPollError(""); return; }
        idle = false;
        if (res.status === 401 || res.status === 404) {
          pageRef.current = undefined;
          setPage(undefined);
          setDenied(true);
          throw new Error("You no longer have access to this group chat.");
        }
        if (!res.ok) throw new Error("Could not refresh messages. Retrying automatically.");
        const data = await res.json() as GroupMessagePage;
        if (!controller.signal.aborted && started === revision.current) {
          etag = res.headers.get("ETag");
          applyPage(data);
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
    const interval = window.setInterval(() => {
      if (!idle || revision.current !== etagRevision || Date.now() - lastRequest >= 9_500) void refresh();
    }, 5000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, url, retry]);

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(""), 2500);
    return () => window.clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    if (!highlight) return;
    const timeout = window.setTimeout(() => setHighlight(undefined), 1600);
    return () => window.clearTimeout(timeout);
  }, [highlight]);

  function scrollToMessage(id: string) {
    const element = document.getElementById(`chat-message-${id}`);
    const box = viewport.current;
    if (!element || !box) return false;
    const top = box.scrollTop + element.getBoundingClientRect().top - box.getBoundingClientRect().top;
    box.scrollTo({ top: top - (box.clientHeight - element.offsetHeight) / 2,
      behavior: reduced ? "instant" : "smooth" });
    setHighlight(id);
    return true;
  }

  useLayoutEffect(() => {
    const box = viewport.current;
    if (!active || !box) return;
    if (jumpTo.current) {
      scrollToMessage(jumpTo.current);
      jumpTo.current = undefined;
    } else if (scrollAnchor.current) {
      box.scrollTop = scrollAnchor.current.top + box.scrollHeight - scrollAnchor.current.height;
      scrollAnchor.current = undefined;
    } else if (follow.current) {
      box.scrollTop = box.scrollHeight;
    }
  }, [active, messages]);

  async function requestPage(path: string, method: "GET" | "POST" | "DELETE" | "PUT" | "PATCH", payload?: object,
    apply: (data: GroupMessagePage) => void = applyPage) {
    if (request.current || denied) return false;
    const controller = new AbortController();
    request.current = controller;
    revision.current++;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(path, { method, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(20_000)]),
        ...(payload ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) } : {}) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not complete this chat action. Try again.");
      if (controller.signal.aborted) return false;
      apply(data);
      return true;
    } catch (err) {
      if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Could not complete this chat action.");
      return false;
    } finally {
      if (!controller.signal.aborted) setBusy(false);
      if (request.current === controller) request.current = null;
    }
  }

  function mutate(path: string, method: "POST" | "DELETE" | "PUT" | "PATCH", payload?: object) {
    return requestPage(path + pageQuery(), method, payload);
  }

  function jump(id: string) {
    follow.current = false;
    if (scrollToMessage(id)) return;
    void requestPage(`${url}?from=${encodeURIComponent(id)}`, "GET", undefined, data => {
      jumpTo.current = id;
      applyPage(data, false);
    });
  }
  function loadOlder() {
    if (!olderCursor) return;
    void requestPage(`${url}?before=${encodeURIComponent(olderCursor)}`, "GET", undefined, data => {
      const box = viewport.current;
      if (box) scrollAnchor.current = { top: box.scrollTop, height: box.scrollHeight };
      follow.current = false;
      applyPage({ ...data, messages: [...data.messages, ...(pageRef.current?.messages ?? [])] }, false);
    });
  }
  function scrollBottom() {
    follow.current = true;
    setShowBottom(false);
    setNewCount(0);
    if (viewport.current) viewport.current.scrollTop = viewport.current.scrollHeight;
  }

  function sendTyping(typing: boolean) {
    if (typing && Date.now() - typingAt.current < 5000) return;
    if (!typing && !typingAt.current) return;
    typingAt.current = typing ? Date.now() : 0;
    void fetch(`${url}/typing`, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ typing }), signal: AbortSignal.timeout(5000) }).catch(() => {});
  }
  function updateDraft(value: string) {
    setDraft(value);
    window.clearTimeout(typingStop.current);
    if (value.trim()) {
      sendTyping(true);
      typingStop.current = window.setTimeout(() => sendTyping(false), 6000);
    } else sendTyping(false);
  }
  useEffect(() => {
    if (!active) sendTyping(false);
    return () => { window.clearTimeout(typingStop.current); };
  }, [active, url]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || request.current || denied) return;
    const replyToId = reply?.id;
    if (pendingSend.current?.text !== text || pendingSend.current?.replyToId !== replyToId) {
      pendingSend.current = { id: crypto.randomUUID(), text, replyToId };
    }
    if (await mutate(url, "POST", pendingSend.current)) {
      pendingSend.current = null;
      setDraft("");
      setReply(undefined);
      window.clearTimeout(typingStop.current);
      typingAt.current = 0;
      composer.current?.focus();
    }
  }

  async function confirm() {
    if (!confirmation) return;
    const { message, action } = confirmation;
    if (await mutate(`${url}/${message.id}${action === "report" ? "/report" : ""}`, action === "delete" ? "DELETE" : "POST")) {
      setNotice(action === "report" ? "Message reported to NoteDeck administrators." : "Message deleted.");
    }
    setConfirmation(undefined);
  }

  async function onReact(message: GroupMessage, emoji: GroupReactionEmoji) {
    const selected = message.reactions?.some(reaction => reaction.emoji === emoji && reaction.own);
    await mutate(`${url}/${message.id}/reaction`, "PUT", { emoji: selected ? null : emoji });
  }
  async function onAction(action: ChatAction, message: GroupMessage) {
    if (action === "reply") {
      setReply({ id: message.id, senderName: message.senderName, text: message.text });
      composer.current?.focus();
    } else if (action === "copy") {
      try {
        await navigator.clipboard.writeText(publicText(message.text));
        setNotice("Copied");
      notify("Message copied.");
      } catch {
        setError("Could not copy the message. Try selecting its text.");
      }
    } else if (action === "edit") {
      setEditing({ id: message.id, text: publicText(message.text) });
    } else if (action === "pin") {
      if (await mutate(`${url}/${message.id}/pin`, "PUT", { pinned: !message.pinned })) setPinnedOpen(true);
    } else if (action === "report" || action === "delete") {
      setConfirmation({ message, action });
    }
  }
  async function saveEdit() {
    if (editing && await mutate(`${url}/${editing.id}`, "PATCH", { text: editing.text.trim() })) setEditing(undefined);
  }
  const actions = { userId, isOwner, busy, onAction, onReact };
  const sheetMessage = messages?.find(message => message.id === sheetId);
  const typing = page?.typing ?? [];
  const pinned = page?.pinned ?? [];

  return <section hidden={!active} aria-labelledby="group-chat-heading" className="group-chat-panel rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]">
    <header className="flex items-center gap-3 max-md:sr-only border-b border-slate-200 px-4 py-4 sm:px-5 dark:border-slate-800">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"><MessageSquare className="size-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <h2 id="group-chat-heading" className="font-semibold">Group chat</h2>
        <p className={muted}>{memberCount} {memberCount === 1 ? "member" : "members"}</p>
      </div>
      <span className={`flex items-center gap-1.5 ${muted}`}><LockKeyhole className="size-4" aria-hidden="true" /> Members only</span>
    </header>
    {!!pinned.length && <div className="border-b border-slate-200 px-3 py-1.5 dark:border-slate-800 sm:px-5">
      <button type="button" aria-expanded={pinnedOpen} onClick={() => setPinnedOpen(value => !value)} className={`${smallButton} w-full justify-between`}>
        <span className="flex items-center gap-2"><Pin className="size-4" aria-hidden="true" /> {pinned.length} pinned {pinned.length === 1 ? "message" : "messages"}</span>
        <ChevronDown className={`size-4 ${pinnedOpen ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {pinnedOpen && <div className="space-y-1 py-1">
        {pinned.map(message => <button type="button" key={message.id} onClick={() => jump(message.id)} disabled={busy}
          className="flex w-full min-w-0 items-baseline gap-2 rounded-lg px-2 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-[#1C2336]">
          <span className="max-w-[35%] truncate font-semibold">{publicText(message.senderName)}</span>
          <span className="min-w-0 flex-1 truncate text-slate-600 dark:text-slate-400">{publicText(message.text)}</span>
        </button>)}
      </div>}
    </div>}
    <div className="group-chat-history relative">
      <div ref={viewport} role="log" aria-label="Group messages" tabIndex={0}
        onScroll={event => {
          const box = event.currentTarget;
          const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 64;
          follow.current = atBottom;
          setShowBottom(!atBottom);
          if (atBottom) setNewCount(0);
        }}
        className="relative h-full space-y-1.5 overflow-y-auto md:h-[min(52dvh,34rem)] md:min-h-64 md:overscroll-contain bg-slate-50/70 px-3 py-2 sm:px-5 md:py-5 dark:bg-[#0B0E17]">
        {olderCursor && <div className="mb-3 text-center"><button type="button" className={smallButton} disabled={busy} onClick={loadOlder}><ChevronUp className="size-4" aria-hidden="true" /> Older messages</button></div>}
        {showLoading && <ChatMessagesSkeleton />}
        {!showLoading && messages?.length === 0 && !denied && <div className="grid min-h-full place-content-center gap-2 px-3 text-center">
          <MessageSquare className="mx-auto size-9 text-indigo-500 dark:text-indigo-300" aria-hidden="true" />
          <h3 className="text-sm font-semibold">Start the conversation</h3>
          <p className={muted}>Ask a question or share what you’re studying.</p>
        </div>}
        {!showLoading && messages?.map((message, index) => {
          const own = message.senderId === userId;
          const previous = messages[index - 1];
          const day = dayFormat.format(new Date(message.createdAt));
          const showDay = !previous || day !== dayFormat.format(new Date(previous.createdAt));
          const grouped = !showDay && previous.senderId === message.senderId &&
            new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime() <= 5 * 60_000;
          const name = publicText(message.senderName);
          const edit = editing?.id === message.id && !message.deletedAt;
          return <div key={message.id}>
            {showDay && <div className={`my-2 flex items-center gap-3 md:my-4 ${muted}`}><span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />{day}<span className="h-px flex-1 bg-slate-200 dark:bg-slate-800" /></div>}
            <div id={`chat-message-${message.id}`} className={`flex items-start gap-2.5 rounded-xl ${grouped ? "" : "mt-3"} ${own ? "flex-row-reverse" : ""} ${highlight === message.id ? "bg-indigo-100 ring-2 ring-indigo-400 dark:bg-indigo-500/20" : ""}`}>
              {grouped ? <span aria-hidden="true" className="size-9 shrink-0" /> : <ProfileAvatar name={name} avatarId={message.avatarId} frameId={message.frameId} avatarUrl={message.avatarUrl} className="size-9 text-sm" />}
              <div className={`flex min-w-0 max-w-[83%] flex-col sm:max-w-[72%] ${own ? "items-end" : "items-start"}`}>
                {!grouped && <div className={`mb-1 flex flex-wrap items-center gap-x-2 ${own ? "justify-end" : ""}`}>
                  <span className="wrap-anywhere text-xs font-semibold">{own ? "You" : name}</span>
                  <time className={muted} dateTime={message.createdAt}>{timeFormat.format(new Date(message.createdAt))}</time>
                </div>}
                {edit ? <div className="w-64 max-w-full space-y-1.5">
                  <textarea aria-label="Edit message" autoFocus rows={3} maxLength={GROUP_MESSAGE_LIMIT} value={editing.text}
                    onChange={event => setEditing({ id: message.id, text: event.target.value })}
                    onKeyDown={event => { if (event.key === "Escape") setEditing(undefined); }} className={inputStyle} />
                  <div className="flex justify-end gap-1">
                    <button type="button" className={smallButton} onClick={() => setEditing(undefined)}>Cancel</button>
                    <button type="button" className={smallButton} disabled={busy || !editing.text.trim()} onClick={() => void saveEdit()}>Save</button>
                  </div>
                </div> : <MessageActionTarget {...actions} message={message} onOpenSheet={entry => setSheetId(entry.id)}>
                  <div className={`min-w-0 wrap-anywhere rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${message.deletedAt
                    ? "border border-slate-200 italic text-slate-500 dark:border-slate-800 dark:text-slate-400"
                    : own ? "rounded-tr-sm bg-[#494bd2] text-white" : "rounded-tl-sm border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#141926]"}`}>
                    {message.reply && <button type="button" disabled={message.reply.unavailable || busy} onClick={() => jump(message.reply!.id)}
                      className={`mb-2 block w-full min-w-0 rounded-lg px-2.5 py-1.5 text-left text-xs ${own ? "bg-white/15 hover:bg-white/25" : "bg-slate-100 hover:bg-slate-200 dark:bg-[#1C2336] dark:hover:bg-slate-700"}`}>
                      <span className="block truncate font-semibold">{publicText(message.reply.senderName)}</span>
                      <span className="block max-w-64 truncate">{publicText(message.reply.text)}</span>
                    </button>}
                    <p className="whitespace-pre-wrap">{publicText(message.text)}</p>
                    {message.editedAt && <span title={new Date(message.editedAt).toLocaleString()} className={`block text-[11px] ${own ? "text-indigo-100" : muted}`}>edited</span>}
                  </div>
                </MessageActionTarget>}
                {!!message.reactions?.length && <div className="mt-1 flex flex-wrap gap-1">
                  {message.reactions.map(reaction => <button key={reaction.emoji} type="button" disabled={busy} aria-pressed={reaction.own}
                    title={reaction.names.map(publicText).join(", ")} aria-label={`${reaction.emoji}, ${reaction.names.map(publicText).join(", ")}`}
                    onClick={() => void onReact(message, reaction.emoji)}
                    className={`flex min-h-9 items-center gap-1 rounded-full md:min-h-7 border px-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${reaction.own
                      ? "border-indigo-400 bg-indigo-100 text-indigo-800 dark:border-indigo-500 dark:bg-indigo-500/20 dark:text-indigo-200"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#141926] dark:text-slate-300"}`}>
                    <span className="text-sm">{reaction.emoji}</span>{reaction.names.length}
                  </button>)}
                </div>}
              </div>
            </div>
          </div>;
        })}
      </div>
      {notice === "Copied" && <p role="status" className="absolute top-3 right-3 z-20 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm dark:border-slate-700 dark:bg-[#141926] dark:text-indigo-300">Copied</p>}
      {showBottom && <button type="button" onClick={scrollBottom}
        className="absolute right-4 bottom-3 z-10 flex min-h-10 items-center gap-2 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold text-indigo-700 shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-slate-700 dark:bg-[#141926] dark:text-indigo-300">
        <ArrowDown className="size-4" aria-hidden="true" />{newCount ? `${newCount} new ${newCount === 1 ? "message" : "messages"}` : "Latest messages"}
      </button>}
    </div>
    <form onSubmit={event => void send(event)} className="sticky bottom-0 z-20 shrink-0 space-y-2 rounded-b-2xl border-t border-slate-200 bg-white p-2 sm:p-4 md:static dark:border-slate-800 dark:bg-[#141926]">
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      {pollError && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{pollError} {!denied && <button type="button" className="min-h-11 px-2 underline" onClick={() => setRetry(value => value + 1)}>Try again</button>}</p>}
      {notice && notice !== "Copied" && <p role="status" className={muted}>{notice}</p>}
      <p role="status" className={`empty:hidden ${muted}`}>{typing.length > 0 ? `${typing.map(publicText).join(", ")} ${typing.length === 1 ? "is" : "are"} typing…` : ""}</p>
      {reply && <div className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-2 dark:bg-[#1C2336]">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">Replying to {publicText(reply.senderName)}</p>
          <p className={`truncate ${muted}`}>{publicText(reply.text)}</p>
        </div>
        <button type="button" aria-label="Cancel reply" onClick={() => setReply(undefined)} className={smallButton}><X className="size-4" aria-hidden="true" /></button>
      </div>}
      <div className="flex items-end gap-2">
        <textarea ref={composer} aria-label="Message" placeholder="Message your study group…" rows={2} maxLength={GROUP_MESSAGE_LIMIT}
          value={draft} disabled={busy || denied} onChange={event => updateDraft(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void send(event); } }}
          className={`${inputStyle} min-h-12 flex-1 max-md:h-12 max-md:text-base`} />
        <button type="submit" disabled={busy || denied || !draft.trim()} aria-label="Send message" className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#494bd2] px-3.5 font-semibold text-white hover:bg-[#3739aa] disabled:opacity-50 sm:px-4"><Send className="size-4" aria-hidden="true" /><span className="hidden text-sm sm:inline">Send</span></button>
      </div>
      <div className={`hidden flex-wrap justify-between gap-2 md:flex ${muted}`}><span>Keep chat respectful.</span><span className="font-mono-nums">{draft.length}/{GROUP_MESSAGE_LIMIT}</span></div>
    </form>
    <MessageActionSheet {...actions} message={sheetMessage} onClose={() => setSheetId(undefined)} />
    <ConfirmDialog open={Boolean(confirmation)} loading={busy} title={confirmation?.action === "report" ? "Report message?" : "Delete message?"}
      message={confirmation?.action === "report" ? "NoteDeck administrators will be able to review this message. Your report is private." : "This message will be marked as deleted for everyone."}
      confirmLabel={confirmation?.action === "report" ? "Report message" : "Delete message"} loadingLabel="Please wait…"
      onCancel={() => setConfirmation(undefined)} onConfirm={() => void confirm()} />
  </section>;
}

function ChatMessagesSkeleton() {
  return <SkeletonFrame label="Loading messages" className="space-y-1.5">
    {Array.from({ length: 5 }, (_, index) => <div key={index} className={"mt-3 flex items-start gap-2.5 " + (index % 2 ? "flex-row-reverse" : "")}>
      <Skeleton variant="circle" className="size-9" />
      <div className="flex min-w-0 max-w-[83%] flex-col sm:max-w-[72%]">
        <Skeleton className="mb-1 h-4 w-24" />
        <Skeleton variant="rect" className="h-10 w-48 max-w-full rounded-2xl" />
      </div>
    </div>)}</SkeletonFrame>;
}
