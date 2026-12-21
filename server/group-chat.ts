import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import { resolveEquipped } from "../src/lib/cosmeticCatalog";
import { avatarImageUrl } from "./avatar-storage";
import type { GroupMessage, GroupMessageNotificationPage, GroupMessagePage, GroupMessageReport } from "../src/types/api";
import type { DatabaseState, StudyGroupRecord } from "./store";
import { AssessmentError } from "./assessments";
import { GROUP_CHAT_PAGE_SIZE, GROUP_MESSAGE_LIMIT, GROUP_PIN_LIMIT, GROUP_REACTIONS, GROUP_TYPING_TTL, type GroupReactionEmoji } from "../src/lib/groupChat";
import { MAX_GROUPS_PER_MEMBER, studyGroupsForUser } from "./study-groups";
import { resolveAccountSettings } from "../src/lib/schemas";

export interface GroupMessageRecord {
  id: string;
  senderId: string;
  text: string;
  createdAt: string;
  sequence?: number;
  reportedBy?: string[];
  reviewed?: boolean;
  deletedAt?: string;
  deletedBy?: string;
  editedAt?: string;
  replyToId?: string;
  pinned?: boolean;
  reactions?: { userId: string; emoji: GroupReactionEmoji }[];
}

const messageText = z.string().max(GROUP_MESSAGE_LIMIT).transform(cleanPlainText).pipe(z.string().min(1));
export const groupMessageId = z.string().min(1).max(64);
export const groupMessageInput = z.strictObject({
  id: z.uuid(),
  text: messageText,
  replyToId: groupMessageId.optional(),
});
export const groupEditInput = z.strictObject({ text: messageText });
export const groupReactionInput = z.strictObject({ emoji: z.enum(GROUP_REACTIONS).nullable() });
export const groupPinInput = z.strictObject({ pinned: z.boolean() });
export const groupChatQuery = z.strictObject({ before: groupMessageId.optional(), from: groupMessageId.optional() })
  .refine(query => !(query.before && query.from));
export const groupTypingInput = z.strictObject({ typing: z.boolean() });

export const groupNotificationCursor = z.record(z.string().max(100), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
  .refine(cursor => Object.keys(cursor).length <= MAX_GROUPS_PER_MEMBER);

function senderName(sender: DatabaseState["users"][number] | undefined) {
  const name = sender?.name ?? "Former member";
  const duplicated = name.match(/^(.+?)\s*\((.+)\)$/);
  return duplicated && duplicated[1].trim() === duplicated[2].trim() ? duplicated[1].trim() : name;
}

function messageView(message: GroupMessageRecord, sender: DatabaseState["users"][number] | undefined, viewerId: string): GroupMessage {
  const equipped = resolveEquipped(sender?.equippedCosmetics);
  return { id: message.id, senderId: message.senderId, senderName: senderName(sender),
    avatarId: equipped.avatar, frameId: equipped.frame, avatarUrl: avatarImageUrl(sender?.avatarUrl),
    text: message.deletedAt ? "This message was deleted" : message.text, createdAt: message.createdAt,
    reported: message.reportedBy?.includes(viewerId) ?? false };
}

export function groupMessages(db: DatabaseState, group: StudyGroupRecord, viewerId: string, before?: string, from?: string): GroupMessagePage {
  const history = group.messages ?? [];
  const end = before ? history.findIndex(message => message.id === before) : history.length;
  const start = from ? history.findIndex(message => message.id === from) : Math.max(0, end - GROUP_CHAT_PAGE_SIZE);
  if (end < 0 || start < 0) throw new AssessmentError(409, "Chat history changed. Return to the latest messages.");
  const users = new Map(db.users.map(user => [user.id, user]));
  const byId = new Map(history.map(message => [message.id, message]));
  const quote = (id: string) => {
    const message = byId.get(id);
    return message ? { id, senderName: senderName(users.get(message.senderId)),
      text: message.deletedAt ? "This message was deleted" : message.text.slice(0, 120) }
      : { id, senderName: "Former member", text: "Message unavailable", unavailable: true };
  };
  const messages = history.slice(start, end).map(message => {
    const view = messageView(message, users.get(message.senderId), viewerId);
    if (message.deletedAt) return { ...view, deletedAt: message.deletedAt };
    return { ...view, editedAt: message.editedAt, pinned: message.pinned,
      ...(message.replyToId ? { reply: quote(message.replyToId) } : {}),
      reactions: GROUP_REACTIONS.flatMap(emoji => {
        const reactors = (message.reactions ?? []).filter(reaction => reaction.emoji === emoji);
        return reactors.length ? [{ emoji, names: reactors.map(reaction => senderName(group.memberIds.includes(reaction.userId) ? users.get(reaction.userId) : undefined)),
          own: reactors.some(reaction => reaction.userId === viewerId) }] : [];
      }) };
  });
  const typing = group.memberIds.filter(id => id !== viewerId && (group.typingByMember?.[id] ?? 0) > Date.now() - GROUP_TYPING_TTL)
    .map(id => senderName(users.get(id)));
  return { messages, olderCursor: start > 0 ? history[start].id : null,
    pinned: history.filter(message => message.pinned && !message.deletedAt).map(message => quote(message.id)), typing };
}

export function groupMessageNotifications(db: DatabaseState, viewerId: string, since?: Record<string, number>): GroupMessageNotificationPage {
  const cursor: Record<string, number> = {};
  const notifications: GroupMessageNotificationPage["notifications"] = [];
  const users = new Map(db.users.map(user => [user.id, user]));
  const muted = resolveAccountSettings(users.get(viewerId)?.settings).muteGroupNotifications;
  for (const group of studyGroupsForUser(db, viewerId)) {
    const latest = group.messageSequence ?? 0;
    const joinedAt = group.notificationStartByMember?.[viewerId];
    const previous = Math.max(since?.[group.id] ?? joinedAt ?? latest, joinedAt ?? 0);
    if (muted || !since || previous > latest) {
      cursor[group.id] = latest;
      continue;
    }
    cursor[group.id] = previous;
    const history = group.messages ?? [];
    const recent: GroupMessageRecord[] = [];
    for (let index = history.length - 1; index >= 0 && (history[index].sequence ?? 0) > previous; index--) {
      recent.push(history[index]);
    }
    for (const message of recent.reverse()) {
      if (notifications.length >= 50) break;
      cursor[group.id] = message.sequence!;
      if (message.senderId === viewerId || message.deletedAt) continue;
      const { reported, ...preview } = messageView(message, users.get(message.senderId), viewerId);
      notifications.push({ ...preview, text: preview.text.slice(0, 180), groupId: group.id, groupName: group.name });
    }
    if (notifications.length < 50 || cursor[group.id] === recent.at(-1)?.sequence) cursor[group.id] = latest;
  }
  return { cursor, notifications: notifications.sort((a, b) => a.createdAt.localeCompare(b.createdAt)) };
}

export function sendGroupMessage(group: StudyGroupRecord, senderId: string, input: z.infer<typeof groupMessageInput>) {
  const messages = group.messages ??= [];
  const previous = messages.find(message => message.id === input.id);
  if (previous) {
    if (previous.senderId !== senderId || previous.replyToId !== input.replyToId || previous.text !== input.text) throw new AssessmentError(409, "Message ID is already in use.");
    return false;
  }
  if (input.replyToId && !messages.some(message => message.id === input.replyToId && !message.deletedAt)) {
    throw new AssessmentError(404, "The message you are replying to is unavailable.");
  }
  if (group.typingByMember) delete group.typingByMember[senderId];
  group.messageSequence = (group.messageSequence ?? 0) + 1;
  messages.push({ ...input, senderId, createdAt: new Date().toISOString(), sequence: group.messageSequence });
  return true;
}

export type ChatMessageChange = { action: "delete" | "report" } |
  { action: "edit"; text: string } | { action: "react"; emoji: GroupReactionEmoji | null } |
  { action: "pin"; pinned: boolean };

export function softDeleteGroupMessage(message: GroupMessageRecord, userId: string) {
  if (message.deletedAt) return false;
  message.deletedAt = new Date().toISOString();
  message.deletedBy = userId;
  message.pinned = false;
  message.reactions = [];
  message.reviewed = true;
  return true;
}

export function changeGroupMessage(group: StudyGroupRecord, userId: string, messageId: string, change: ChatMessageChange | "delete" | "report") {
  const input = typeof change === "string" ? { action: change } : change;
  const message = group.messages?.find(entry => entry.id === messageId);
  if (!message) throw new AssessmentError(404, "Message not found.");
  if (input.action === "delete") {
    if (message.senderId !== userId && group.ownerId !== userId) throw new AssessmentError(403, "Only the sender or group owner can remove this message.");
    return softDeleteGroupMessage(message, userId);
  }
  if (message.deletedAt) throw new AssessmentError(409, "This message was deleted.");
  if (input.action === "edit") {
    if (message.senderId !== userId) throw new AssessmentError(403, "Only the sender can edit this message.");
    if (message.text === input.text) return false;
    message.text = input.text;
    message.editedAt = new Date().toISOString();
    return true;
  }
  if (input.action === "react") {
    const reactions = message.reactions ??= [];
    const previous = reactions.find(reaction => reaction.userId === userId);
    if (previous?.emoji === input.emoji || (!previous && input.emoji === null)) return false;
    message.reactions = reactions.filter(reaction => reaction.userId !== userId);
    if (input.emoji) message.reactions.push({ userId, emoji: input.emoji });
    return true;
  }
  if (input.action === "pin") {
    if (group.ownerId !== userId) throw new AssessmentError(403, "Only the group owner can pin messages.");
    if (Boolean(message.pinned) === input.pinned) return false;
    if (input.pinned && (group.messages ?? []).filter(entry => entry.pinned && !entry.deletedAt).length >= GROUP_PIN_LIMIT) {
      throw new AssessmentError(409, "Unpin a message before pinning another (3 maximum).");
    }
    message.pinned = input.pinned;
    return true;
  }
  if (message.senderId === userId) throw new AssessmentError(400, "You cannot report your own message.");
  const reporters = message.reportedBy ??= [];
  if (reporters.includes(userId)) return false;
  reporters.push(userId);
  message.reviewed = false;
  return true;
}

export function changeGroupTyping(group: StudyGroupRecord, userId: string, typing: boolean) {
  const members = group.typingByMember ??= {};
  if (!typing) {
    if (!members[userId]) return false;
    delete members[userId];
    return true;
  }
  const now = Date.now();
  if ((members[userId] ?? 0) > now - 4_000) return false;
  for (const id of Object.keys(members)) if (members[id] <= now - GROUP_TYPING_TTL) delete members[id];
  members[userId] = now;
  return true;
}

export function groupMessageReports(db: DatabaseState): GroupMessageReport[] {
  const users = new Map(db.users.map(user => [user.id, user]));
  return (db.studyGroups ?? []).flatMap(group => (group.messages ?? [])
    .filter(message => !message.deletedAt && message.reportedBy?.length && !message.reviewed)
    .map(message => ({ groupId: group.id, groupName: group.name, messageId: message.id,
      senderName: senderName(users.get(message.senderId)), text: message.text,
      createdAt: message.createdAt, reportCount: message.reportedBy!.length })));
}
