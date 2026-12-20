import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import { resolveEquipped } from "../src/lib/cosmeticCatalog";
import { materialKinds, type DiscoveryResult, type MaterialKind, type PublicMaterial, type PublicMaterialDetail, type PublicProfile } from "../src/types/discovery";
import { avatarObjectName } from "./avatar-storage";
import { hasCurrentQuizBank, mockBank } from "./generated-test";
import { MOCK_TEST_TYPES } from "../src/lib/quizFormat";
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

export function materialCount(db: DatabaseState, set: StudySetRecord, kind: MaterialKind) {
  return kind === "flashcards" ? db.cards.filter(card => card.setId === set.id).length : testBank(set, kind).length;
}

function materialSummary(db: DatabaseState, set: StudySetRecord, kind: MaterialKind, owner: UserRecord): PublicMaterial | undefined {
  const publication = set.publications?.[kind];
  if (!publication?.is_public || owner.suspended) return;
  const itemCount = materialCount(db, set, kind);
  if (!itemCount) return;
  return { id: set.id, kind, title: set.title, owner: profileFields(owner), itemCount,
    description: publication.description, tags: publication.tags };
}

export function publicMaterialDetail(db: DatabaseState, id: string, kind: MaterialKind): PublicMaterialDetail | undefined {
  const set = db.studySets.find(row => row.id === id);
  const owner = set && db.users.find(user => user.id === set.userId);
  const summary = set && owner && materialSummary(db, set, kind, owner);
  if (!summary || !set) return;
  if (kind === "flashcards") return { ...summary, cards: db.cards.filter(card => card.setId === set.id)
    .sort((a, b) => a.position - b.position).map(({ term, definition }) => ({ term, definition })) };
  // Only question text and choices are public.
  return { ...summary, questions: testBank(set, kind).map(({ prompt, choices }) => ({ prompt, choices: [...choices].sort() })) };
}

export function profileMaterials(db: DatabaseState, owner: UserRecord) {
  return db.studySets.filter(set => set.userId === owner.id).flatMap(set =>
    materialKinds.flatMap(kind => materialSummary(db, set, kind, owner) ?? []));
}

export function searchDiscovery(db: DatabaseState, viewerId: string, query: z.infer<typeof discoveryQuery>, candidates?: Set<string>) {
  const term = query.q.toLowerCase();
  const matches = (text: string) => text.toLowerCase().includes(term);
  const accepts = (kind: DiscoveryResult["kind"], id: string) => (query.type === "all" || query.type === kind) &&
    (!candidates || candidates.has(`${kind}:${id}`));
  const users = db.users.filter(user => !user.suspended && user.id !== viewerId);
  const results: DiscoveryResult[] = users.filter(user => accepts("users", user.id) && matches(user.name)).map(user =>
    ({ id: user.id, kind: "users", title: user.name, owner: profileFields(user), itemCount: profileMaterials(db, user).length }));
  const owners = new Map(users.map(user => [user.id, user]));
  for (const set of db.studySets) {
    const owner = owners.get(set.userId);
    if (!owner) continue;
    for (const kind of materialKinds) {
      if (!accepts(kind, set.id) || !(matches(set.title) || set.publications?.[kind]?.tags.some(matches))) continue;
      const material = materialSummary(db, set, kind, owner);
      if (material) results.push(material);
    }
  }
  const order = ["users", ...materialKinds];
  results.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
  return { results: results.slice(query.offset, query.offset + query.limit), total: results.length };
}
