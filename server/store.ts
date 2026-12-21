import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import postgres from "postgres";
import type { AccountSettings, GenerationPreferences, StudyGuideContent, AiGenerationOutput, StudyCoverage } from "../src/lib/schemas";
import type { LearningVideoResults, StudyChatTurn } from "../src/types/api";
import type { IssuedAttempt, AssessmentEvidence } from "./assessments";
import type { GeneratedTest, MockTest } from "./generated-test";
import type { EquippedCosmetics } from "../src/types/wallet";
import type { PointTransactionRecord } from "./wallet";
import type { MatchRoundRecord } from "./match-rounds";
import type { SprintRoundRecord } from "./sprint-rounds";
import type { GroupMockRound } from "./group-mock";
import type { GroupMessageRecord } from "./group-chat";
import { recordChanges, recordSnapshot, restoreRecords, storageRecords, type Collection, type StoredRecord } from "./record-storage";
import type { MaterialKind, Publications, PublicContentReport, SavedFrom } from "../src/types/discovery";

export interface UserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash?: string;
  googleSubject?: string;
  role?: "admin" | "user";
  suspended?: boolean;
  sessionVersion?: number;
  termsAcceptedAt?: string;
  termsVersion?: string;
  equippedCosmetics?: EquippedCosmetics;
  avatarUrl?: string;
  settings?: Partial<AccountSettings>;
  createdAt: string;
}

export interface StudySource {
  text: string;
  truncated: boolean;
}

export interface StudySetRecord {
  id: string;
  userId: string;
  folderId: string | null;
  title: string;
  publications?: Publications;
  savedFrom?: SavedFrom;
  sourceType: "manual" | "ai" | "audio";
  studySource?: StudySource;
  coverage?: StudyCoverage;
  chatTurns?: StudyChatTurn[];
  pendingAssessment?: IssuedAttempt;
  generatedTest?: GeneratedTest;
  mockTest?: MockTest;
  mockTestVariants?: Partial<Record<"identification" | "situational", { questions: MockTest; version: number }>>;
  practiceQuizVersion?: number;
  mockQuizVersion?: number;
  quizPreferences?: GenerationPreferences;
  pendingMockAttempt?: IssuedAttempt;
  pendingMatchAttempt?: IssuedAttempt;
  createdAt: string;
  updatedAt: string;
}

export interface FolderRecord {
  id: string;
  userId: string;
  name: string;
}

export interface StudyGroupRecord {
  id: string;
  name: string;
  ownerId: string;
  memberIds: string[];
  inviteCode: string;
  createdAt: string;
  mockRound?: GroupMockRound;
  messages?: GroupMessageRecord[];
  messageSequence?: number;
  typingByMember?: Record<string, number>;
  notificationStartByMember?: Record<string, number>;
}

export interface CardRecord {
  id: string;
  setId: string;
  term: string;
  definition: string;
  sourceGroup?: number;
  position: number;
  isStarred: boolean;
  masteryStatus: "new" | "learning" | "mastered";
}

export interface StudyGuideRecord {
  id: string;
  userId: string;
  folderId?: string | null;
  setId: string | null;
  title: string;
  content: StudyGuideContent;
  createdAt: string;
  updatedAt: string;
}

export interface QuizAttemptRecord {
  id: string;
  userId: string;
  setId: string;
  attemptType: "set_test" | "practice_test" | "mock_test" | "match";
  evidence?: AssessmentEvidence;
  score: number;
  total: number;
  createdAt: string;
  notificationRead?: boolean;
}

export interface GenerationJobRecord {
  id: string;
  userId: string;
  status: "pending" | "processing" | "done" | "failed";
  stepMessage: string;
  sourceKind: "text" | "file" | "audio";
  studySource?: StudySource;
  previewResult: AiGenerationOutput | null;
  quizPreferences?: GenerationPreferences;
  generatedTest?: GeneratedTest;
  practiceQuizVersion?: number;
  resultSetId: string | null;
  resultGuideId: string | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  notificationRead?: boolean;
}

export interface DatabaseState {
  users: UserRecord[];
  folders?: FolderRecord[];
  studyGroups?: StudyGroupRecord[];
  studySets: StudySetRecord[];
  setLikes?: { id: string; userId: string; setType: MaterialKind; setId: string; createdAt: string }[];
  reports?: PublicContentReport[];
  cards: CardRecord[];
  studyGuides: StudyGuideRecord[];
  quizAttempts: QuizAttemptRecord[];
  pointTransactions?: PointTransactionRecord[];
  matchRounds?: MatchRoundRecord[];
  sprintRounds?: SprintRoundRecord[];
  generationJobs: GenerationJobRecord[];
  adminAudit?: { actorId: string; targetId: string; action: string; createdAt: string }[];
}

const DATA_DIR = path.resolve(process.cwd(), ".data");
const DB_FILE = path.join(DATA_DIR, "db.json");
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
export const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

let database: ReturnType<typeof postgres> | undefined;
let storageFormat: 1 | 2 = 1;
let avatarTableAvailable = false;
let publicationSearchAvailable = false;
let likesIndexAvailable = false;
let publicContentTablesAvailable = false;
const avatarSnapshots = new WeakMap<DatabaseState, Map<string, string>>();
const snapshots = new WeakMap<DatabaseState, string>();
const recordSnapshots = new WeakMap<DatabaseState, { revision: string; records: Map<string, string> }>();
const localVideoCache = new Map<string, LearningVideoResults>();
let videoCleanup: ReturnType<typeof setInterval> | undefined;

export class StoreConflict extends Error {}

export async function initializeStorage(): Promise<void> {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    if (process.env.NODE_ENV === "production") throw new Error("DATABASE_URL is required in production.");
    return;
  }
  const connection = new URL(url);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(connection.hostname);
  // Ignore connection-string SSL flags. Always verify remote server certificates.
  for (const key of ["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey"]) connection.searchParams.delete(key);
  let ssl: false | "verify-full" | { ca: Buffer; rejectUnauthorized: true } = local ? false : "verify-full";
  if (connection.hostname.endsWith(".pooler.supabase.com")) {
    // Supabase's shared pooler uses its own root CA. Keep hostname verification enabled.
    const ca = fs.readFileSync(new URL("./supabase-root.crt", import.meta.url));
    ssl = { ca, rejectUnauthorized: true };
  }
  database = postgres(connection.href, { ssl, max: 5, connect_timeout: 10 });
  const [storage] = await database<{ storage_format: number }[]>`
    select coalesce((to_jsonb(s)->>'storage_format')::int, 1) as storage_format
    from notedeck_private.study_store s where id = 1
  `;
  if (storage?.storage_format !== 1 && storage?.storage_format !== 2) throw new Error("NoteDeck storage is not initialized.");
  storageFormat = storage.storage_format;
  const [avatarTable] = await database<{ available: boolean }[]>`select to_regclass('notedeck_private.user_avatars') is not null as available`;
  avatarTableAvailable = avatarTable.available;
  const [publicationTable] = await database<{ available: boolean }[]>`select to_regclass('notedeck_private.study_publications') is not null as available`;
  publicationSearchAvailable = storageFormat === 2 && publicationTable.available;
  const [likesTable] = await database<{ available: boolean }[]>`select to_regclass('notedeck_private.set_likes') is not null as available`;
  likesIndexAvailable = publicationSearchAvailable && likesTable.available;
  const [contentTables] = await database<{ available: boolean }[]>`select
    to_regclass('notedeck_private.saved_set_refs') is not null and
    to_regclass('notedeck_private.reports') is not null as available`;
  publicContentTablesAvailable = contentTables.available;
  // Legacy storage remains usable during a rolling deployment. Restart after migration.
  if (storageFormat === 1) return;
  await clearExpiredVideoResults();
  videoCleanup = setInterval(() => {
    void clearExpiredVideoResults().catch(() => console.error("Could not clear expired video recommendations."));
  }, 60 * 60 * 1000);
  videoCleanup.unref();
}

export async function closeStorage(): Promise<void> {
  clearInterval(videoCleanup);
  await database?.end();
}

async function clearExpiredVideoResults() {
  if (database && storageFormat === 2) await database`delete from notedeck_private.youtube_recommendations where expires_at <= now()`;
  for (const [id, result] of localVideoCache) {
    if (Date.parse(result.expiresAt) <= Date.now()) localVideoCache.delete(id);
  }
}

export async function readVideoResults(setId: string): Promise<LearningVideoResults | null> {
  if (database && storageFormat === 2) {
    const [result] = await database<LearningVideoResults[]>`
      select query, videos, expires_at::text as "expiresAt" from notedeck_private.youtube_recommendations
      where set_id = ${setId} and expires_at > now()
    `;
    return result ?? null;
  }
  await clearExpiredVideoResults();
  return localVideoCache.get(setId) ?? null;
}

export async function saveVideoResults(setId: string, result: LearningVideoResults) {
  if (database && storageFormat === 2) {
    await database`
      insert into notedeck_private.youtube_recommendations (set_id, query, videos, expires_at)
      values (${setId}, ${result.query}, ${database.json(result.videos as unknown as postgres.JSONValue)}, ${result.expiresAt})
      on conflict (set_id) do update set query = excluded.query, videos = excluded.videos, expires_at = excluded.expires_at
    `;
    return;
  }
  await clearExpiredVideoResults();
  if (!localVideoCache.has(setId) && localVideoCache.size >= 200) {
    const oldest = localVideoCache.keys().next().value;
    if (oldest) localVideoCache.delete(oldest);
  }
  localVideoCache.set(setId, result);
}

export async function deleteVideoResults(setId: string) {
  if (database && storageFormat === 2) await database`delete from notedeck_private.youtube_recommendations where set_id = ${setId}`;
  localVideoCache.delete(setId);
}

export async function exportVideoResults(setIds: string[]) {
  if (!setIds.length) return [];
  if (database && storageFormat === 2) return database<(LearningVideoResults & { setId: string })[]>`
    select set_id as "setId", query, videos, expires_at::text as "expiresAt"
    from notedeck_private.youtube_recommendations where set_id = any(${setIds}::text[]) and expires_at > now()
  `;
  await clearExpiredVideoResults();
  return setIds.flatMap(setId => {
    const result = localVideoCache.get(setId);
    return result ? [{ setId, ...result }] : [];
  });
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const candidate = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(originalHex, "hex");
  if (candidate.length !== original.length) return false;
  return crypto.timingSafeEqual(candidate, original);
}

export function createSessionToken(user: UserRecord): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: user.id, iat: Date.now(), version: user.sessionVersion ?? 0 }),
    "utf8"
  ).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined, state: DatabaseState): string | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      uid?: string;
      version?: number;
      iat?: number;
    };
    const now = Date.now();
    if (typeof parsed.uid !== "string" || typeof parsed.iat !== "number" ||
        !Number.isSafeInteger(parsed.iat) || parsed.iat > now || now - parsed.iat >= SESSION_DURATION_MS) return null;
    const user = state.users.find((record) => record.id === parsed.uid);
    if (!user || user.suspended || (parsed.version ?? 0) !== (user.sessionVersion ?? 0)) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function emptyDatabase(): DatabaseState {
  return {
    users: [],
    studySets: [],
    cards: [],
    studyGuides: [],
    quizAttempts: [],
    matchRounds: [],
    sprintRounds: [],
    generationJobs: [],
  };
}

export function removeLegacyDemo(state: DatabaseState): boolean {
  const demo = state.users.find((user) => user.id === "user-demo-student" && user.email === "demo@notedeck.app");
  if (!demo) return false;

  const setIds = new Set(state.studySets.filter((set) => set.userId === demo.id).map((set) => set.id));
  state.users = state.users.filter((user) => user.id !== demo.id);
  state.studySets = state.studySets.filter((set) => !setIds.has(set.id));
  state.cards = state.cards.filter((card) => !setIds.has(card.setId));
  state.studyGuides = state.studyGuides.filter((guide) => guide.userId !== demo.id);
  state.quizAttempts = state.quizAttempts.filter((attempt) => attempt.userId !== demo.id && !setIds.has(attempt.setId));
  state.pointTransactions = state.pointTransactions?.filter(entry => entry.userId !== demo.id);
  state.matchRounds = state.matchRounds?.filter(entry => entry.userId !== demo.id);
  state.sprintRounds = state.sprintRounds?.filter(entry => entry.userId !== demo.id);
  state.generationJobs = state.generationJobs.filter((job) => job.userId !== demo.id);
  state.folders = state.folders?.filter((folder) => folder.userId !== demo.id);
  state.adminAudit = state.adminAudit?.filter((entry) => entry.actorId !== demo.id && entry.targetId !== demo.id);
  return true;
}

export async function readDb(): Promise<DatabaseState> {
  if (database && storageFormat === 1) {
    const [row] = await database<{ state: DatabaseState; revision: string }[]>`
      select state, revision::text from notedeck_private.study_store where id = 1
    `;
    if (!row) throw new Error("NoteDeck storage is not initialized.");
    snapshots.set(row.state, row.revision);
    await loadAvatarUrls(row.state);
    return row.state;
  }
  if (database) {
    const rows = await database<(StoredRecord & { revision: string; collections: Collection[] })[]>`
      select s.revision::text, s.collections, r.collection, r.record_id, r.ordinal, r.payload
      from notedeck_private.study_store s left join notedeck_private.study_records r on true
      where s.id = 1 and s.storage_format = 2 order by r.collection, r.ordinal
    `;
    if (!rows.length) throw new Error("NoteDeck storage is not initialized.");
    const records = rows.filter(row => row.collection !== null)
      .map(({ collection, record_id, ordinal, payload }) => ({ collection, record_id, ordinal, payload }));
    const state = restoreRecords(rows[0].collections, records);
    recordSnapshots.set(state, { revision: rows[0].revision, records: recordSnapshot(records) });
    await loadAvatarUrls(state);
    return state;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_FILE)) {
    const state = emptyDatabase();
    writeLocalDb(state);
    snapshots.set(state, fs.readFileSync(DB_FILE, "utf8"));
    return state;
  }
  const raw = fs.readFileSync(DB_FILE, "utf8");
  const state = JSON.parse(raw) as DatabaseState;
  snapshots.set(state, raw);
  if (removeLegacyDemo(state)) await writeDb(state);
  return state;
}

// Read-only endpoints can load a subset. Keep full revision-checked snapshots for writes.
export async function readScopedDb(token: string, scope: "notifications" | "group" | "generation" | "home" | "library", recordId?: string): Promise<DatabaseState> {
  if (!database || storageFormat !== 2) return readDb();
  const state = emptyDatabase();
  let userId: string;
  try {
    const claims = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8"));
    if (typeof claims.uid !== "string") return state;
    userId = claims.uid;
  } catch { return state; }
  const [user] = await database<{ payload: UserRecord }[]>`
    select payload from notedeck_private.users where record_id = ${userId}
  `;
  if (!user) return state;
  state.users = [user.payload];
  if (verifySessionToken(token, state) !== userId) return state;
  if (scope === "home" || scope === "library") {
    const collections: Collection[] = scope === "home" ? ["studySets", "studyGuides", "quizAttempts"] : ["studySets", "studyGuides"];
    const records = await database<StoredRecord[]>`
      with owned_sets as (select record_id from notedeck_private.study_sets where payload->>'userId' = ${userId})
      select collection, record_id, ordinal, payload from notedeck_private.study_records
      where (collection = any(${collections}::text[]) and payload->>'userId' = ${userId})
        or (collection = 'cards' and payload->>'setId' in (select record_id from owned_sets))
        or (${scope === "library"} and collection = 'setLikes' and payload->>'setId' in (select record_id from owned_sets))
      order by collection, ordinal
    `;
    return { ...state, ...restoreRecords([...collections, "cards", "setLikes"], records) };
  }
  if (scope === "generation") {
    const jobs = await database<{ payload: GenerationJobRecord }[]>`
      select payload - 'studySource' - 'generatedTest' as payload
      from notedeck_private.generation_jobs where record_id = ${recordId!} and payload->>'userId' = ${userId}
    `;
    state.generationJobs = jobs.map(row => row.payload);
    return state;
  }
  if (scope === "notifications") {
    const records = await database<StoredRecord[]>`
      select collection, record_id, ordinal,
        case collection
          when 'studySets' then payload - array['studySource', 'chatTurns', 'pendingAssessment', 'pendingMockAttempt', 'pendingMatchAttempt', 'generatedTest', 'mockTest', 'mockTestVariants']
          when 'generationJobs' then (payload - array['studySource', 'generatedTest']) || '{"previewResult":null}'::jsonb
          else payload
        end as payload
      from notedeck_private.study_records
      where collection in ('studySets', 'quizAttempts', 'generationJobs') and payload->>'userId' = ${userId}
      order by collection, ordinal
    `;
    return { ...state, ...restoreRecords(["studySets", "quizAttempts", "generationJobs"], records) };
  }
  const groups = await database<{ payload: StudyGroupRecord }[]>`
    select payload - 'mockRound' as payload from notedeck_private.study_groups
    where (payload->'memberIds') ? ${userId} and (${recordId ?? null}::text is null or record_id = ${recordId ?? null})
    order by ordinal
  `;
  state.studyGroups = groups.map(row => row.payload);
  const participantIds = [...new Set(state.studyGroups.flatMap(group => [
    ...group.memberIds, ...(group.messages ?? []).map(message => message.senderId),
  ]))].filter(id => id !== userId);
  if (participantIds.length) {
    const participants = await database<{ payload: UserRecord }[]>`select payload from notedeck_private.users where record_id = any(${participantIds}::text[])`;
    state.users.push(...participants.map(row => row.payload));
  }
  if (avatarTableAvailable) {
    const avatars = await database<{ user_id: string; avatar_url: string }[]>`
      select user_id, avatar_url from notedeck_private.user_avatars where user_id = any(${state.users.map(row => row.id)}::text[])
    `;
    const urls = new Map(avatars.map(row => [row.user_id, row.avatar_url]));
    for (const row of state.users) row.avatarUrl = urls.get(row.id);
  }
  return state;
}

export function avatarStorageReady() {
  return !database || avatarTableAvailable;
}

export function databaseRevision(state: DatabaseState) {
  return database ? recordSnapshots.get(state)?.revision ?? snapshots.get(state) : undefined;
}

// PostgreSQL filters indexed titles/tags; the authenticated snapshot supplies the
// current visibility, counts and strictly projected response fields.
export async function discoveryCandidates(query: string) {
  if (!database || !publicationSearchAvailable) return undefined;
  const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const rows = await database<{ id: string; kind: string }[]>`
    select set_id as id, kind from notedeck_private.study_publications
    where is_public and (title ilike ${pattern} or notedeck_private.publication_tags_text(tags) ilike ${pattern})
    union all
    select record_id as id, 'users' as kind from notedeck_private.users
    where payload->>'name' ilike ${pattern}
  `;
  return new Set(rows.map(({ kind, id }) => `${kind}:${id}`));
}

export function likesStorageReady() {
  return !database || storageFormat === 1 || likesIndexAvailable;
}

export function publicContentStorageReady() {
  return !database || storageFormat === 1 || publicContentTablesAvailable;
}

export async function leaderboardCandidates(cutoff: string | null) {
  if (!database || !likesIndexAvailable) return undefined;
  const rows = cutoff ? await database<{ id: string; kind: MaterialKind }[]>`
    select distinct l.set_id as id, l.set_type as kind
    from notedeck_private.set_likes l join notedeck_private.study_publications p
      on p.set_id = l.set_id and p.kind = l.set_type
    where p.is_public and l.created_at >= ${cutoff}::timestamptz
  ` : await database<{ id: string; kind: MaterialKind }[]>`
    select set_id as id, kind from notedeck_private.study_publications
    where is_public and like_count > 0 order by like_count desc
  `;
  return new Set(rows.map(({ id, kind }) => `${kind}:${id}`));
}

async function loadAvatarUrls(state: DatabaseState) {
  if (!database || !avatarTableAvailable) return;
  const rows = await database<{ user_id: string; avatar_url: string }[]>`select user_id, avatar_url from notedeck_private.user_avatars`;
  const urls = new Map(rows.map(row => [row.user_id, row.avatar_url]));
  for (const user of state.users) user.avatarUrl = urls.get(user.id);
  avatarSnapshots.set(state, urls);
}

function withoutAvatarUrls(state: DatabaseState): DatabaseState {
  if (!avatarTableAvailable) return state;
  return { ...state, users: state.users.map(({ avatarUrl, ...user }) => user) };
}

async function saveAvatarUrls(tx: postgres.TransactionSql, state: DatabaseState, snapshot: DatabaseState) {
  if (!avatarTableAvailable) return;
  const before = avatarSnapshots.get(snapshot)!;
  const after = new Map(state.users.flatMap(user => user.avatarUrl ? [[user.id, user.avatarUrl] as const] : []));
  for (const id of before.keys()) if (!after.has(id)) {
    await tx`delete from notedeck_private.user_avatars where user_id = ${id}`;
  }
  for (const [id, url] of after) if (before.get(id) !== url) {
    await tx`insert into notedeck_private.user_avatars (user_id, avatar_url) values (${id}, ${url})
      on conflict (user_id) do update set avatar_url = excluded.avatar_url`;
  }
  return after;
}

export async function writeDb(state: DatabaseState, snapshot = state): Promise<void> {
  if (state.setLikes?.length) {
    const users = new Set(state.users.map(user => user.id));
    const sets = new Set(state.studySets.map(set => set.id));
    state.setLikes = state.setLikes.filter(like => users.has(like.userId) && sets.has(like.setId));
  }
  if (database && storageFormat === 1) {
    const revision = snapshots.get(snapshot);
    if (revision === undefined) throw new Error("Write requires a current storage snapshot.");
    const result = await database.begin(async tx => {
      const [row] = await tx<{ revision: string }[]>`
      update notedeck_private.study_store
      set state = ${tx.json(withoutAvatarUrls(state) as unknown as postgres.JSONValue)}, revision = revision + 1
      where id = 1 and revision = ${revision}::bigint returning revision::text
      `;
      if (!row) throw new StoreConflict("The account data changed. Try again.");
      const avatars = await saveAvatarUrls(tx, state, snapshot);
      return { revision: row.revision, avatars };
    });
    snapshots.set(state, result.revision);
    if (result.avatars) avatarSnapshots.set(state, result.avatars);
    return;
  }
  if (database) {
    const previous = recordSnapshots.get(snapshot);
    if (!previous) throw new Error("Write requires a current storage snapshot.");
    const records = storageRecords(withoutAvatarUrls(state), previous.records);
    const { upserts, deletes, next } = recordChanges(previous.records, records);
    const collections = Object.keys(state).filter(key => state[key as Collection] !== undefined);
    const result = await database.begin(async tx => {
      const [row] = await tx<{ revision: string }[]>`
        update notedeck_private.study_store set revision = revision + 1, collections = ${collections}::text[]
        where id = 1 and storage_format = 2 and revision = ${previous.revision}::bigint returning revision::text
      `;
      if (!row) throw new StoreConflict("The account data changed. Try again.");
      if (deletes.length) await tx`
        delete from notedeck_private.study_records r using jsonb_to_recordset(${tx.json(deletes)}::jsonb)
        as d(collection text, record_id text) where r.collection = d.collection and r.record_id = d.record_id
      `;
      if (upserts.length) await tx`
        insert into notedeck_private.study_records (collection, record_id, ordinal, payload)
        select collection, record_id, ordinal, payload from jsonb_to_recordset(${tx.json(upserts as unknown as postgres.JSONValue)}::jsonb)
        as r(collection text, record_id text, ordinal integer, payload jsonb)
        on conflict (collection, record_id) do update set ordinal = excluded.ordinal, payload = excluded.payload
      `;
      const avatars = await saveAvatarUrls(tx, state, snapshot);
      return { revision: row.revision, avatars };
    });
    recordSnapshots.set(state, { revision: result.revision, records: next });
    if (result.avatars) avatarSnapshots.set(state, result.avatars);
    return;
  }
  const revision = snapshots.get(snapshot);
  if (revision === undefined) throw new Error("Write requires a current storage snapshot.");
  if (fs.readFileSync(DB_FILE, "utf8") !== revision) throw new StoreConflict("The account data changed. Try again.");
  snapshots.set(state, writeLocalDb(state));
  const setIds = new Set(state.studySets.map(set => set.id));
  for (const setId of localVideoCache.keys()) if (!setIds.has(setId)) localVideoCache.delete(setId);
}

function writeLocalDb(state: DatabaseState): string {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tempFile = path.join(DATA_DIR, `db.${process.pid}.tmp`);
  const serialized = JSON.stringify(state, null, 2);
  fs.writeFileSync(tempFile, serialized, { encoding: "utf8", mode: 0o600 });
  fs.renameSync(tempFile, DB_FILE);
  return serialized;
}
