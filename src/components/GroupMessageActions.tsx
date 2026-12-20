import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Copy, Flag, Pencil, Pin, PinOff, Reply, SmilePlus, Trash2, X } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { GROUP_REACTIONS, type GroupReactionEmoji } from "../lib/groupChat";
import type { GroupMessage } from "../types/api";

export type ChatAction = "react" | "reply" | "copy" | "pin" | "edit" | "report" | "delete";
type ActionsProps = {
  message: GroupMessage;
  userId: string;
  isOwner: boolean;
  busy: boolean;
  onAction: (action: ChatAction, message: GroupMessage) => void;
  onReact: (message: GroupMessage, emoji: GroupReactionEmoji) => void;
};

const actionStyle = "inline-flex shrink-0 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-[#1C2336]";
const ease = [0.23, 1, 0.32, 1] as const;

function messageActions(message: GroupMessage, userId: string, isOwner: boolean) {
  const own = message.senderId === userId;
  const actions: { action: ChatAction; label: string; icon: typeof Reply; disabled?: boolean }[] = [
    { action: "react", label: "React", icon: SmilePlus },
    { action: "reply", label: "Reply", icon: Reply },
    { action: "copy", label: "Copy", icon: Copy },
  ];
  if (isOwner) actions.push({ action: "pin", label: message.pinned ? "Unpin" : "Pin", icon: message.pinned ? PinOff : Pin });
  if (own) actions.push({ action: "edit", label: "Edit", icon: Pencil });
  else actions.push({ action: "report", label: message.reported ? "Reported" : "Report", icon: Flag, disabled: message.reported });
  if (own || isOwner) actions.push({ action: "delete", label: "Delete", icon: Trash2 });
  return actions;
}

function ReactionPicker({ message, busy, onReact, large }: Pick<ActionsProps, "message" | "busy" | "onReact"> & { large?: boolean }) {
  return <div className={`flex flex-wrap items-center justify-between gap-0.5 ${large ? "justify-evenly" : ""}`} role="group" aria-label="Choose a reaction">
    {GROUP_REACTIONS.map(emoji => {
      const own = message.reactions?.some(reaction => reaction.emoji === emoji && reaction.own) ?? false;
      return <button key={emoji} type="button" aria-pressed={own} aria-label={`React ${emoji}`} disabled={busy}
        onClick={() => onReact(message, emoji)}
        className={`${actionStyle} ${large ? "size-11 text-2xl" : "size-8 text-lg"} ${own ? "bg-indigo-100 dark:bg-indigo-500/25" : ""}`}>{emoji}</button>;
    })}
  </div>;
}

function ActionButtons({ message, userId, isOwner, busy, onAction, onReact, large = false }: ActionsProps & { large?: boolean }) {
  const [picker, setPicker] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);
  const reactRef = useRef<HTMLButtonElement>(null);
  const wasPicker = useRef(false);
  useEffect(() => {
    if (picker) {
      pickerRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"], button')?.focus();
    } else if (wasPicker.current) {
      reactRef.current?.focus();
    }
    wasPicker.current = picker;
  }, [picker]);
  if (picker) return <div ref={pickerRef} className={large ? "space-y-3" : "flex items-center"}>
    <ReactionPicker message={message} busy={busy} large={large} onReact={(entry, emoji) => { onReact(entry, emoji); setPicker(false); }} />
    <button type="button" aria-label="Back to message actions" onClick={() => setPicker(false)}
      className={`${actionStyle} ${large ? "min-h-11 w-full text-sm" : "size-7"}`}>{large ? "Back to actions" : <X className="size-4" aria-hidden="true" />}</button>
  </div>;
  return <div role="group" aria-label="Message actions" className={large ? "grid grid-cols-2 gap-2" : "flex items-center gap-0.5"}>
    {messageActions(message, userId, isOwner).map(({ action, label, icon: Icon, disabled }) =>
      <button key={action} ref={action === "react" ? reactRef : undefined} type="button" title={label} aria-label={label} disabled={busy || disabled}
        onClick={() => action === "react" ? setPicker(true) : onAction(action, message)}
        className={`${actionStyle} ${large ? "min-h-12 justify-start gap-3 px-3 text-sm font-medium" : "size-8"} ${action === "delete" ? "text-red-600 dark:text-red-400" : ""}`}>
        <Icon className={large ? "size-5" : "size-4"} aria-hidden="true" />{large && label}
      </button>)}
  </div>;
}

export function MessageActionTarget({ children, onOpenSheet, ...props }: ActionsProps & {
  children: React.ReactNode;
  onOpenSheet: (message: GroupMessage) => void;
}) {
  const { message, userId } = props;
  const target = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number; origin: string }>();
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const reduced = useReducedMotion() || document.documentElement.dataset.reduceMotion === "true";
  const own = message.senderId === userId;
  const open = (hovered || focused) && !message.deletedAt;

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const bounds = target.current?.getBoundingClientRect();
      if (!bounds) return;
      const viewport = target.current?.closest('[role="log"]')?.getBoundingClientRect();
      if (viewport && (bounds.bottom <= viewport.top || bounds.top >= viewport.bottom)) { setPosition(undefined); return; }
      const width = 232;
      const height = 42;
      const side = own ? bounds.left - width : bounds.right;
      const fits = side >= 4 && side + width <= window.innerWidth - 4;
      const left = fits ? side : own ? bounds.right - width : bounds.left;
      const top = fits ? bounds.top : bounds.top >= height + 4 ? bounds.top - height : bounds.bottom;
      setPosition({ left: Math.max(4, Math.min(left, window.innerWidth - width - 4)),
        top: Math.max(4, Math.min(top, window.innerHeight - height - 4)),
        origin: fits ? (own ? "right center" : "left center") : "center bottom" });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, own]);

  function cancelHold() {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  }
  useEffect(() => () => { if (hold.current) window.clearTimeout(hold.current.timer); }, []);

  function startHold(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "touch" || message.deletedAt || (event.target as HTMLElement).closest("button,textarea")) return;
    cancelHold();
    hold.current = { x: event.clientX, y: event.clientY, timer: window.setTimeout(() => {
      hold.current = null;
      if (window.getSelection()?.isCollapsed !== false) {
        setHovered(false);
        onOpenSheet(message);
      }
    }, 550) };
  }

  return <div ref={target} tabIndex={message.deletedAt ? undefined : 0}
    className="group/message relative min-w-0 max-w-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    onPointerEnter={event => { if (event.pointerType === "mouse" || event.pointerType === "pen") setHovered(true); }}
    onPointerLeave={event => { setHovered(false); if (event.pointerType === "touch") cancelHold(); }}
    onFocus={event => { if ((event.target as HTMLElement).matches(":focus-visible")) setFocused(true); }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    onPointerDown={startHold}
    onPointerMove={event => { const pressed = hold.current; if (pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) > 10) cancelHold(); }}
    onPointerUp={cancelHold} onPointerCancel={cancelHold}
    onKeyDown={event => {
      if (event.target === event.currentTarget && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10") || event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        onOpenSheet(message);
      }
      if (event.key === "Escape") { setHovered(false); setFocused(false); }
    }}>
    {children}
    {open && position && <div className="pointer-events-none fixed z-[70] flex w-[232px] p-0.5 opacity-0 group-hover/message:pointer-events-auto group-hover/message:opacity-100 group-focus-within/message:pointer-events-auto group-focus-within/message:opacity-100"
      style={{ top: position.top, left: position.left, justifyContent: own ? "flex-end" : "flex-start" }}>
      <motion.div initial={focused ? false : { opacity: 0, transform: reduced ? "none" : "scale(0.96)" }}
        animate={{ opacity: 1, transform: "scale(1)" }} transition={{ duration: 0.14, ease }}
        style={{ transformOrigin: position.origin }}
        className="flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-md dark:border-slate-700 dark:bg-[#141926]">
        <ActionButtons {...props} />
      </motion.div>
    </div>}
  </div>;
}

export function MessageActionSheet({ message, onClose, ...props }: Omit<ActionsProps, "message"> & {
  message?: GroupMessage;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);
  const reduced = useReducedMotion() || document.documentElement.dataset.reduceMotion === "true";
  const open = Boolean(message && !message.deletedAt);
  useEffect(() => {
    if (open && !dialog.current?.open) dialog.current?.showModal();
    if (!open && dialog.current?.open) dialog.current.close();
  }, [open]);
  return <dialog ref={dialog} aria-label="Message actions"
    onCancel={event => { event.preventDefault(); onClose(); }}
    onPointerDown={event => { backdropDown.current = event.target === event.currentTarget; }}
    onClick={event => { if (backdropDown.current && event.target === event.currentTarget) onClose(); backdropDown.current = false; }}
    className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[calc(100dvh-env(safe-area-inset-top))] w-full max-w-none overflow-y-auto rounded-t-2xl border border-slate-200 bg-white p-0 text-slate-900 backdrop:bg-black/50 dark:border-slate-700 dark:bg-[#141926] dark:text-slate-100 sm:mx-auto sm:max-w-md">
    {message && open && <motion.div key={message.id} initial={{ opacity: 0, transform: reduced ? "none" : "translateY(16px)" }}
      animate={{ opacity: 1, transform: "translateY(0)" }} transition={{ duration: 0.22, ease }}
      className="space-y-3 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Message actions</h3>
        <button type="button" onClick={onClose} aria-label="Close message actions" className={`${actionStyle} size-10`}><X className="size-5" aria-hidden="true" /></button>
      </div>
      <ActionButtons {...props} large message={message} onAction={(action, entry) => { onClose(); props.onAction(action, entry); }}
        onReact={(entry, emoji) => { onClose(); props.onReact(entry, emoji); }} />
    </motion.div>}
  </dialog>;
}
