import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import { resolveEquipped } from "../src/lib/cosmeticCatalog";
import { avatarImageUrl } from "./avatar-storage";
import type { GroupMessage, GroupMessageNotificationPage, GroupMessagePage, GroupMessageReport } from "../src/types/api";
import type { DatabaseState, StudyGroupRecord } from "./store";
import { AssessmentError } from "./assessments";
import { GROUP_CHAT_PAGE_SIZE, GROUP_MESSAGE_LIMIT } from "../src/lib/groupChat";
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
}

export const groupMessageInput = z.strictObject({
  id: z.uuid(),
  text: z.string().max(GROUP_MESSAGE_LIMIT).transform(cleanPlainText).pipe(z.string().min(1)),
});

export const groupNotificationCursor = z.record(z.string().max(100), z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER))
  .refine(cursor => Object.keys(cursor).length <= MAX_GROUPS_PER_MEMBER);

function messageView(message: GroupMessageRecord, sender: DatabaseState["users"][number] | undefined, viewerId: string): GroupMessage {
  const equipped = resolveEquipped(sender?.equippedCosmetics);
  return { id: message.id, senderId: message.senderId, senderName: sender?.name ?? "Former member",
    avatarId: equipped.avatar, frameId: equipped.frame, avatarUrl: avatarImageUrl(sender?.avatarUrl), text: message.text, createdAt: message.createdAt,
    reported: message.reportedBy?.includes(viewerId) ?? false };
}

export function groupMessages(db: DatabaseState, group: StudyGroupRecord, viewerId: string, before?: string): GroupMessagePage {
  const history = group.messages ?? [];
  const end = before ? history.findIndex(message => message.id === before) : history.length;
  if (end < 0) throw new AssessmentError(409, "Chat history changed. Return to the latest messages.");
  const start = Math.max(0, end - GROUP_CHAT_PAGE_SIZE);
  const users = new Map(db.users.map(user => [user.id, user]));
  const messages = history.slice(start, end).map(message => messageView(message, users.get(message.senderId), viewerId));
  return { messages, olderCursor: start > 0 ? history[start].id : null };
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
      if (message.senderId === viewerId) continue;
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
    if (previous.senderId !== senderId || previous.text !== input.text) throw new AssessmentError(409, "Message ID is already in use.");
    return false;
  }
  group.messageSequence = (group.messageSequence ?? 0) + 1;
  messages.push({ ...input, senderId, createdAt: new Date().toISOString(), sequence: group.messageSequence });
  return true;
}

export function changeGroupMessage(group: StudyGroupRecord, userId: string, messageId: string, action: "delete" | "report") {
  const message = group.messages?.find(entry => entry.id === messageId);
  if (!message) throw new AssessmentError(404, "Message not found.");
  if (action === "delete") {
    if (message.senderId !== userId && group.ownerId !== userId) throw new AssessmentError(403, "Only the sender or group owner can remove this message.");
    group.messages = group.messages!.filter(entry => entry.id !== messageId);
    return true;
  }
  if (message.senderId === userId) throw new AssessmentError(400, "You cannot report your own message.");
  const reporters = message.reportedBy ??= [];
  if (reporters.includes(userId)) return false;
  reporters.push(userId);
  message.reviewed = false;
  return true;
}

export function groupMessageReports(db: DatabaseState): GroupMessageReport[] {
  const users = new Map(db.users.map(user => [user.id, user.name]));
  return (db.studyGroups ?? []).flatMap(group => (group.messages ?? [])
    .filter(message => message.reportedBy?.length && !message.reviewed)
    .map(message => ({ groupId: group.id, groupName: group.name, messageId: message.id,
      senderName: users.get(message.senderId) ?? "Former member", text: message.text,
      createdAt: message.createdAt, reportCount: message.reportedBy!.length })));
}
