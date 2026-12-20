import crypto from "node:crypto";
import type { StudyGroupDetail, StudyGroupSummary } from "../src/types/api";
import type { DatabaseState, StudyGroupRecord } from "./store";
import { resolveEquipped } from "../src/lib/cosmeticCatalog";
import { avatarImageUrl } from "./avatar-storage";

export const MAX_GROUPS_PER_MEMBER = 25;
export const MAX_STUDY_GROUP_MEMBERS = 50;

export function studyGroupsForUser(db: DatabaseState, userId: string) {
  return (db.studyGroups ?? []).filter(({ memberIds }) => memberIds.includes(userId));
}

export function summarizeStudyGroup(group: StudyGroupRecord, userId: string): StudyGroupSummary {
  return { id: group.id, name: group.name, isOwner: group.ownerId === userId, memberCount: group.memberIds.length };
}

export function studyGroupDetail(db: DatabaseState, group: StudyGroupRecord, userId: string): StudyGroupDetail | null {
  if (!group.memberIds.includes(userId)) return null;
  const memberIds = new Set(group.memberIds);
  const members = db.users.filter(({ id }) => memberIds.has(id)).map(({ id, name, equippedCosmetics, avatarUrl }) => {
    const equipped = resolveEquipped(equippedCosmetics);
    return { id, name, isOwner: id === group.ownerId, avatarId: equipped.avatar, frameId: equipped.frame, avatarUrl: avatarImageUrl(avatarUrl) };
  });
  const summary = summarizeStudyGroup(group, userId);
  return { ...summary, members, ...(summary.isOwner ? { inviteCode: group.inviteCode } : {}) };
}

export function newStudyGroupInviteCode(db: DatabaseState): string {
  let code: string;
  do {
    code = crypto.randomBytes(8).toString("hex").toUpperCase();
  } while (db.studyGroups?.some((group) => group.inviteCode === code));
  return code;
}

export function removeUserFromStudyGroups(db: DatabaseState, userId: string): void {
  if (!db.studyGroups) return;
  db.studyGroups = db.studyGroups.filter(({ ownerId }) => ownerId !== userId);
  for (const group of db.studyGroups) {
    group.memberIds = group.memberIds.filter((id) => id !== userId);
    if (group.notificationStartByMember) delete group.notificationStartByMember[userId];
    if (group.typingByMember) delete group.typingByMember[userId];
    if (group.messages) group.messages = group.messages.filter(message => message.senderId !== userId);
    for (const message of group.messages ?? []) {
      message.reportedBy = message.reportedBy?.filter(id => id !== userId);
      message.reactions = message.reactions?.filter(reaction => reaction.userId !== userId);
      if (message.deletedBy === userId) delete message.deletedBy;
    }
    if (group.mockRound) {
      group.mockRound.entrants = group.mockRound.entrants.filter(entry => entry.userId !== userId);
      group.mockRound.leaderboard = group.mockRound.leaderboard?.filter(entry => entry.userId !== userId);
    }
  }
}
