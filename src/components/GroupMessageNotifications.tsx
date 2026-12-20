import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { ProfileAvatar } from "./ProfileAvatar";
import { publicText } from "../lib/publicText";
import type { GroupMessageNotification, GroupMessageNotificationPage } from "../types/api";

const notificationKey = (message: GroupMessageNotification) => `${message.groupId}:${message.id}`;

function MessageToast({ message, onDismiss, onOpen }: {
  message: GroupMessageNotification;
  onDismiss: (key: string) => void;
  onOpen: (groupId: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const remaining = useRef(5_000);
  const key = notificationKey(message);
  useEffect(() => {
    if (hovered || focused) return;
    const started = performance.now();
    const timeout = window.setTimeout(() => onDismiss(key), remaining.current);
    return () => {
      window.clearTimeout(timeout);
      remaining.current = Math.max(0, remaining.current - (performance.now() - started));
    };
  }, [hovered, focused, key, onDismiss]);

  return <div className="flex min-w-0 items-start gap-1 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg dark:border-slate-700 dark:bg-[#141926]"
    onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
    <button type="button" onClick={() => onOpen(message.groupId)} className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl p-2 text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:hover:bg-[#1C2336]"
      aria-label={`Open ${publicText(message.groupName)} chat. ${publicText(message.senderName)}: ${publicText(message.text)}`}>
      <ProfileAvatar name={publicText(message.senderName)} avatarId={message.avatarId} frameId={message.frameId} avatarUrl={message.avatarUrl} className="size-12 text-lg" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{publicText(message.senderName)}</span>
        <span className="block truncate text-xs font-medium text-indigo-700 dark:text-indigo-300">{publicText(message.groupName)}</span>
        <span className="mt-1 block truncate text-sm text-slate-600 dark:text-slate-400">{publicText(message.text)}</span>
      </span>
    </button>
    <button type="button" onClick={() => onDismiss(key)} aria-label="Dismiss message notification" className="grid size-11 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5B6CFA] dark:text-slate-400 dark:hover:bg-[#1C2336]">
      <X aria-hidden="true" className="size-4" />
    </button>
  </div>;
}

export function GroupMessageNotifications({ activeGroupId, reduceMotion, onOpenChat }: {
  activeGroupId?: string;
  reduceMotion: boolean;
  onOpenChat: (groupId: string) => void;
}) {
  const [queue, setQueue] = useState<GroupMessageNotification[]>([]);
  const cursor = useRef<GroupMessageNotificationPage["cursor"] | undefined>(undefined);
  const activeGroup = useRef(activeGroupId);
  activeGroup.current = activeGroupId;

  useEffect(() => {
    const controller = new AbortController();
    let fetching = false;
    let idle = false;
    let lastRequest = 0;
    async function refresh() {
      if (fetching || document.hidden) return;
      fetching = true;
      lastRequest = Date.now();
      const viewingAtStart = activeGroup.current;
      try {
        const query = cursor.current ? `?cursor=${encodeURIComponent(JSON.stringify(cursor.current))}` : "";
        const response = await fetch(`/api/study-groups/message-notifications${query}`, {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]), cache: "no-store",
        });
        if (!response.ok) return;
        const page = await response.json() as GroupMessageNotificationPage;
        if (controller.signal.aborted) return;
        cursor.current = page.cursor;
        idle = page.notifications.length === 0;
        setQueue(current => {
          const next = [...current, ...page.notifications.filter(message => message.groupId !== viewingAtStart)].filter(message =>
            message.groupId !== activeGroup.current && Object.hasOwn(page.cursor, message.groupId));
          return next.length === current.length && next.every((message, index) => message === current[index]) ? current : next;
        });
      } catch {
        // Keep the last successful cursor for the next poll.
      } finally {
        fetching = false;
      }
    }
    void refresh();
    const interval = window.setInterval(() => {
      if (!idle || Date.now() - lastRequest >= 9_500) void refresh();
    }, 5_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  useEffect(() => {
    setQueue(current => current.filter(message => message.groupId !== activeGroupId));
  }, [activeGroupId]);

  const dismiss = useCallback((key: string) => setQueue(current => current.filter(message => notificationKey(message) !== key)), []);

  function open(groupId: string) {
    setQueue(current => current.filter(message => message.groupId !== groupId));
    onOpenChat(groupId);
  }

  return <ul aria-label="New group messages" aria-live="polite" aria-relevant="additions" className="pointer-events-none fixed inset-x-3 top-[max(.75rem,env(safe-area-inset-top,0px))] z-40 mx-auto flex max-h-[calc(100dvh-var(--mobile-nav-content-height,4.5rem)-env(safe-area-inset-bottom,0px)-env(safe-area-inset-top,0px)-1.5rem)] max-w-sm flex-col gap-2 overflow-y-auto p-1 md:inset-x-auto md:top-auto md:right-4 md:bottom-20 md:mx-0 md:max-h-[calc(100dvh-6rem)] md:w-88">
    <AnimatePresence mode="popLayout">
      {queue.slice(0, 3).map(message => <motion.li key={notificationKey(message)}
        initial={reduceMotion ? false : { opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }} transition={{ duration: reduceMotion ? 0 : 0.2 }}
        className="pointer-events-auto min-w-0 shrink-0">
        <MessageToast message={message} onDismiss={dismiss} onOpen={open} />
      </motion.li>)}
    </AnimatePresence>
  </ul>;
}
