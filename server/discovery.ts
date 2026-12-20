import { randomUUID } from "node:crypto";
import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import { resolveEquipped } from "../src/lib/cosmeticCatalog";
import { leaderboardPeriods, materialKinds, reportReasons, type AdminContentReport, type DiscoveryResult, type LeaderboardPage, type LeaderboardPeriod, type LikeState, type MaterialKind, type PublicMaterial, type PublicMaterialDetail, type PublicProfile, type PublicProfilePage, type RankedCreator, type RankedMaterial, type ReportTarget, type SaveState } from "../src/types/discovery";
import { avatarObjectName } from "./avatar-storage";
import { hasCurrentQuizBank, mockBank } from "./generated-test";
import { MOCK_TEST_TYPES } from "../src/lib/quizFormat";
import { AssessmentError } from "./assessments";
import type { DatabaseState, StudySetRecord, UserRecord } from "./store";

export const kindSchema = z.enum(materialKinds);
export const publicationInput = z.strictObject({
  is_public: z.boolean(),
  description: z.string().trim().max(500).transform(cleanPlainText),
  tags: z.array(z.string().trim().min(1).max(32).transform(cleanPlainText).pipe(z.string().min(1))).max(8)
    .transform(tags => [...new Set(tags.map(tag => tag.toLowerCase()))]),
});
export const discoveryQuery = z.strictObject({
  q: z.string().trim().min(1).max(120).transform(cleanPlainText).pipe(z.string().min(1)),
  type: z.enum(["all", "users", ...materialKinds]).default("all"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});
export const likeInput = z.strictObject({ liked: z.boolean() });
export const saveInput = z.strictObject({});
export const targetSchema = z.enum(["users", ...materialKinds]);
export const targetIdSchema = z.string().min(1).max(256);
export const reportInput = z.strictObject({
  reason: z.enum(reportReasons),
  note: z.string().trim().max(1000).transform(cleanPlainText).default(""),
});
export const reviewInput = z.strictObject({ action: z.enum(["dismiss", "unpublish"]) });
export const leaderboardQuery = z.strictObject({
  type: z.enum(["all", "creators", ...materialKinds]).default("all"),
  period: z.enum(leaderboardPeriods).default("all"),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

export function leaderboardCutoff(period: LeaderboardPeriod, now = Date.now()) {
  if (period === "all") return null;
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  if (period === "month") start.setUTCDate(1);
  else start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  return start.toISOString();
}

export function likeIndex(db: DatabaseState, viewerId: string, cutoff?: string | null) {
  const counts = new Map<string, { likeCount: number; liked: boolean; periodLikes: number }>();
  for (const like of db.setLikes ?? []) {
    const key = `${like.setType}:${like.setId}`;
    const count = counts.get(key) ?? { likeCount: 0, liked: false, periodLikes: 0 };
    count.likeCount++;
    if (like.userId === viewerId) count.liked = true;
    if (!cutoff || like.createdAt >= cutoff) count.periodLikes++;
    counts.set(key, count);
  }
  return counts;
}
type LikeIndex = ReturnType<typeof likeIndex>;

function likeState(index: LikeIndex, viewerId: string, ownerId: string, kind: MaterialKind, id: string): LikeState {
  const count = index.get(`${kind}:${id}`);
  return { likeCount: count?.likeCount ?? 0, liked: count?.liked ?? false, canLike: viewerId !== ownerId };
}

export function ownerLikeStates(db: DatabaseState, set: StudySetRecord, index = likeIndex(db, set.userId), cardCount?: number) {
  return Object.fromEntries(materialKinds.filter(kind => set.publications?.[kind]?.is_public && materialCount(db, set, kind, cardCount))
    .map(kind => [kind, likeState(index, set.userId, set.userId, kind, set.id)])) as Partial<Record<MaterialKind, LikeState>>;
}

export function profileFields(user: UserRecord): PublicProfile {
  const equipped = resolveEquipped(user.equippedCosmetics);
  return {
    id: user.id, name: user.name, avatarId: equipped.avatar, frameId: equipped.frame,
    avatarUrl: avatarObjectName(user.avatarUrl) ? `/api/discovery/users/${encodeURIComponent(user.id)}/avatar` : undefined,
  };
}

function testBank(set: StudySetRecord, kind: "practice" | "mock") {
  return kind === "practice"
    ? (hasCurrentQuizBank(set, "test") ? set.generatedTest ?? [] : [])
    : MOCK_TEST_TYPES.flatMap(type => hasCurrentQuizBank(set, "mock", type) ? mockBank(set, type)?.questions ?? [] : []);
}

export function materialCount(db: DatabaseState, set: StudySetRecord, kind: MaterialKind, cardCount?: number) {
  return kind === "flashcards" ? cardCount ?? db.cards.filter(card => card.setId === set.id).length : testBank(set, kind).length;
}

function countCards(db: DatabaseState) {
  const counts = new Map<string, number>();
  for (const card of db.cards) counts.set(card.setId, (counts.get(card.setId) ?? 0) + 1);
  return counts;
}

function materialSummary(db: DatabaseState, set: StudySetRecord, kind: MaterialKind, owner: UserRecord, viewerId: string, index: LikeIndex, allowReported = false, cardCount?: number): PublicMaterial | undefined {
  const publication = set.publications?.[kind];
  if (!publication?.is_public || owner.suspended || (!allowReported && openReportCount(db, kind, set.id) >= 5)) return;
  const itemCount = materialCount(db, set, kind, cardCount);
  if (!itemCount) return;
  return { id: set.id, kind, title: set.title, owner: profileFields(owner), itemCount,
    description: publication.description, tags: publication.tags, ...likeState(index, viewerId, owner.id, kind, set.id) };
}

export function publicMaterialDetail(db: DatabaseState, id: string, kind: MaterialKind, viewerId: string): PublicMaterialDetail | undefined {
  const set = db.studySets.find(row => row.id === id);
  const owner = set && db.users.find(user => user.id === set.userId);
  const admin = db.users.some(user => user.id === viewerId && user.role === "admin" && !user.suspended);
  const summary = set && owner && materialSummary(db, set, kind, owner, viewerId, likeIndex(db, viewerId), admin);
  if (!summary || !set) return;
  const state = { ...summary, ...saveState(db, viewerId, set, kind), reported: hasReported(db, viewerId, kind, id) };
  if (kind === "flashcards") return { ...state, cards: db.cards.filter(card => card.setId === set.id)
    .sort((a, b) => a.position - b.position).map(({ term, definition }) => ({ term, definition })) };
  // Only question text and choices are public.
  return { ...state, questions: testBank(set, kind).map(({ prompt, choices }) => ({ prompt, choices: [...choices].sort() })) };
}

export function profileMaterials(db: DatabaseState, owner: UserRecord, viewerId: string, index = likeIndex(db, viewerId)) {
  const cardCounts = countCards(db);
  return db.studySets.filter(set => set.userId === owner.id).flatMap(set =>
    materialKinds.flatMap(kind => materialSummary(db, set, kind, owner, viewerId, index, false, cardCounts.get(set.id) ?? 0) ?? []));
}

export function publicProfilePage(db: DatabaseState, owner: UserRecord, viewerId: string): PublicProfilePage {
  const materials = profileMaterials(db, owner, viewerId);
  return { profile: profileFields(owner), materials, joinedAt: owner.createdAt,
    totalLikes: materials.reduce((sum, material) => sum + material.likeCount, 0),
    reported: hasReported(db, viewerId, "users", owner.id) };
}

function saveState(db: DatabaseState, viewerId: string, set: StudySetRecord, kind: MaterialKind): SaveState {
  const copies = db.studySets.filter(copy => copy.savedFrom?.setId === set.id && copy.savedFrom.kind === kind);
  return { saveCount: copies.length, savedSetId: copies.find(copy => copy.userId === viewerId)?.id, canSave: set.userId !== viewerId };
}

export function savePublicMaterial(db: DatabaseState, viewerId: string, kind: MaterialKind, id: string) {
  const original = db.studySets.find(set => set.id === id);
  const owner = original && db.users.find(user => user.id === original.userId);
  if (!original || !owner || !materialSummary(db, original, kind, owner, viewerId, likeIndex(db, viewerId))) {
    throw new AssessmentError(404, "Published material is unavailable.");
  }
  if (owner.id === viewerId) throw new AssessmentError(403, "You cannot save your own material.");
  const previous = saveState(db, viewerId, original, kind);
  if (previous.savedSetId) return { changed: false, value: previous };

  const now = new Date().toISOString();
  const copy: StudySetRecord = {
    id: `set-${randomUUID()}`, userId: viewerId, folderId: null, title: original.title,
    sourceType: "manual", createdAt: now, updatedAt: now, savedFrom: { setId: id, kind, ownerName: owner.name },
  };
  if (kind === "flashcards") {
    const cards = db.cards.filter(card => card.setId === id).map(({ term, definition, position }) => ({
      id: randomUUID(), setId: copy.id, term, definition, position, isStarred: false, masteryStatus: "new" as const,
    }));
    db.cards.push(...cards);
  } else if (kind === "practice") {
    copy.generatedTest = structuredClone(original.generatedTest);
    copy.practiceQuizVersion = original.practiceQuizVersion;
  } else {
    if (hasCurrentQuizBank(original, "mock")) {
      copy.mockTest = structuredClone(original.mockTest);
      copy.mockQuizVersion = original.mockQuizVersion;
    }
    for (const type of ["identification", "situational"] as const) {
      if (hasCurrentQuizBank(original, "mock", type)) {
        copy.mockTestVariants = { ...copy.mockTestVariants, [type]: structuredClone(original.mockTestVariants![type]) };
      }
    }
  }
  db.studySets.push(copy);
  return { changed: true, value: saveState(db, viewerId, original, kind) };
}

function hasReported(db: DatabaseState, viewerId: string, targetType: ReportTarget, targetId: string) {
  return (db.reports ?? []).some(report => report.reporterId === viewerId && report.targetType === targetType && report.targetId === targetId);
}

function openReportCount(db: DatabaseState, targetType: ReportTarget, targetId: string) {
  return new Set((db.reports ?? []).filter(report => report.targetType === targetType && report.targetId === targetId && report.status === "open")
    .map(report => report.reporterId)).size;
}

export function reportPublicContent(db: DatabaseState, viewerId: string, targetType: ReportTarget, targetId: string, input: z.infer<typeof reportInput>) {
  if (hasReported(db, viewerId, targetType, targetId)) throw new AssessmentError(409, "You have already reported this item.");
  const exists = targetType === "users" ? db.users.some(user => user.id === targetId && !user.suspended)
    : publicMaterialDetail(db, targetId, targetType, viewerId);
  if (!exists) throw new AssessmentError(404, "Public content is unavailable.");
  (db.reports ??= []).push({ id: randomUUID(), reporterId: viewerId, targetType, targetId, ...input, status: "open", createdAt: new Date().toISOString() });
  return { changed: true, value: { reported: true } };
}

export function openContentReports(db: DatabaseState): AdminContentReport[] {
  return (db.reports ?? []).filter(report => report.status === "open").map(report => ({ ...report,
    targetName: (report.targetType === "users" ? db.users.find(user => user.id === report.targetId)?.name
      : db.studySets.find(set => set.id === report.targetId)?.title) ?? "Unavailable content",
  }));
}

export function reviewContentReport(db: DatabaseState, id: string, action: z.infer<typeof reviewInput>["action"]) {
  const report = db.reports?.find(row => row.id === id && row.status === "open");
  if (!report) throw new AssessmentError(404, "Open report not found.");
  if (action === "dismiss") report.status = "dismissed";
  else {
    if (report.targetType === "users") throw new AssessmentError(400, "Only study sets can be unpublished.");
    const set = db.studySets.find(row => row.id === report.targetId);
    const publication = set?.publications?.[report.targetType];
    if (publication) Object.assign(publication, { is_public: false, published_at: null });
    for (const row of db.reports!) {
      if (row.targetType === report.targetType && row.targetId === report.targetId && row.status === "open") row.status = "unpublished";
    }
  }
  return { changed: true, value: openContentReports(db) };
}

export function searchDiscovery(db: DatabaseState, viewerId: string, query: z.infer<typeof discoveryQuery>, candidates?: Set<string>) {
  const term = query.q.toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(term);
  const accepts = (kind: DiscoveryResult["kind"], id: string) => (query.type === "all" || query.type === kind) &&
    (!candidates || candidates.has(`${kind}:${id}`));
  const users = db.users.filter(user => !user.suspended && user.id !== viewerId);
  const index = likeIndex(db, viewerId);
  const cardCounts = countCards(db);
  const results: DiscoveryResult[] = users.filter(user => accepts("users", user.id) && matches(user.name)).map(user =>
    ({ id: user.id, kind: "users", title: user.name, owner: profileFields(user), itemCount: profileMaterials(db, user, viewerId, index).length }));
  const owners = new Map(users.map(user => [user.id, user]));
  for (const set of db.studySets) {
    const owner = owners.get(set.userId);
    if (!owner) continue;
    for (const kind of materialKinds) {
      if (!accepts(kind, set.id) || !(matches(set.title) || set.publications?.[kind]?.tags.some(matches))) continue;
      const material = materialSummary(db, set, kind, owner, viewerId, index, false, cardCounts.get(set.id) ?? 0);
      if (material) results.push(material);
    }
  }
  const order = ["users", ...materialKinds];
  results.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return { results: results.slice(query.offset, query.offset + query.limit), total: results.length };
}

export function changeLike(db: DatabaseState, viewerId: string, id: string, kind: MaterialKind, liked: boolean) {
  const set = db.studySets.find(row => row.id === id);
  const owner = set && db.users.find(user => user.id === set.userId);
  if (!set || !owner || !materialSummary(db, set, kind, owner, viewerId, likeIndex(db, viewerId))) return { status: 404 as const };
  if (owner.id === viewerId) return { status: 403 as const };
  const likes = db.setLikes ?? [];
  const existing = likes.find(like => like.userId === viewerId && like.setId === id && like.setType === kind);
  if (liked && !existing) {
    db.setLikes = [...likes, { id: JSON.stringify([viewerId, kind, id]), userId: viewerId, setId: id, setType: kind, createdAt: new Date().toISOString() }];
  } else if (!liked && existing) {
    db.setLikes = likes.filter(like => like.id !== existing.id);
  }
  return { status: 200 as const, changed: liked !== Boolean(existing), state: likeState(likeIndex(db, viewerId), viewerId, owner.id, kind, id) };
}

export function getLeaderboard(db: DatabaseState, viewerId: string, query: z.infer<typeof leaderboardQuery>, candidates?: Set<string>, cutoff = leaderboardCutoff(query.period)): LeaderboardPage {
  const index = likeIndex(db, viewerId, cutoff);
  const cardCounts = countCards(db);
  const owners = new Map(db.users.map(user => [user.id, user]));
  const materials: RankedMaterial[] = [];
  for (const set of db.studySets) {
    const owner = owners.get(set.userId);
    if (!owner || owner.suspended) continue;
    for (const kind of materialKinds) {
      if (query.type !== "all" && query.type !== "creators" && query.type !== kind) continue;
      const key = `${kind}:${set.id}`;
      const periodLikes = index.get(key)?.periodLikes ?? 0;
      if (!periodLikes || (candidates && !candidates.has(key))) continue;
      const material = materialSummary(db, set, kind, owner, viewerId, index, false, cardCounts.get(set.id) ?? 0);
      if (material) materials.push({ ...material, periodLikes, rank: 0 });
    }
  }
  let results: (RankedMaterial | RankedCreator)[] = materials;
  if (query.type === "creators") {
    const creators = new Map<string, RankedCreator>();
    for (const material of materials) {
      const creator = creators.get(material.owner.id) ?? { owner: material.owner, periodLikes: 0, materialCount: 0, rank: 0 };
      creator.periodLikes += material.periodLikes;
      creator.materialCount++;
      creators.set(material.owner.id, creator);
    }
    results = [...creators.values()];
  }
  results.sort((a, b) => b.periodLikes - a.periodLikes ||
    ("kind" in a ? a.title : a.owner.name).localeCompare("kind" in b ? b.title : b.owner.name) ||
    ("kind" in a ? `${a.kind}:${a.id}` : a.owner.id).localeCompare("kind" in b ? `${b.kind}:${b.id}` : b.owner.id));
  return { total: results.length, results: results.slice(query.offset, query.offset + query.limit)
    .map((result, index) => ({ ...result, rank: query.offset + index + 1 })) };
}
