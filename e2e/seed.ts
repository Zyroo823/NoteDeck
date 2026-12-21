import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import postgres from "postgres";
import { loadTestEnvironment } from "./environment";
import { storageRecords } from "../server/record-storage";
import { hashPassword, type DatabaseState, type StudySetRecord } from "../server/store";
import { QUIZ_DIFFICULTY_VERSION } from "../server/generated-test";
import { MOCK_QUESTIONS } from "../src/lib/quizFormat";

export const password = "NoteDeck-e2e-only-123";
export const users = {
  A: { id: "e2e-user-a", name: "E2E Alice", email: "alice@example.test", role: "admin" as const },
  B: { id: "e2e-user-b", name: "E2E Bob", email: "bob@example.test", role: "user" as const },
};
export const sets = {
  A: { id: "e2e-set-a", title: "E2E Biology public" },
  private: { id: "e2e-set-private", title: "E2E Biology private" },
  B: { id: "e2e-set-b", title: "E2E Chemistry" },
};
export const groupId = "e2e-group";

function seedState(): DatabaseState {
  const now = new Date().toISOString();
  const publication = { is_public: true, published_at: now, description: "", tags: [] };
  const makeSet = (set: typeof sets.A, userId: string): StudySetRecord => ({
    ...set, userId, folderId: null, sourceType: "manual", createdAt: now, updatedAt: now,
  });
  const studySets = [
    { ...makeSet(sets.A, users.A.id), mockQuizVersion: QUIZ_DIFFICULTY_VERSION,
      mockTest: Array.from({ length: MOCK_QUESTIONS }, (_, i) => ({
        prompt: `E2E question ${i + 1}`, choices: ["Right choice", "Wrong choice", "Other choice", "Another choice"],
        correctIndex: 0, explanation: "The right choice is correct.",
      })) },
    makeSet(sets.private, users.A.id),
    { ...makeSet(sets.B, users.B.id), publications: { flashcards: publication } },
  ];
  return {
    users: Object.values(users).map(user => ({ ...user, passwordHash: hashPassword(password), createdAt: now })),
    studySets,
    cards: studySets.flatMap(set => Array.from({ length: 8 }, (_, i) => ({
      id: `${set.id}-card-${i}`, setId: set.id, term: `Term ${i + 1}`, definition: `Definition ${i + 1}`,
      position: i, isStarred: false, masteryStatus: "new" as const,
    }))),
    studyGroups: [{ id: groupId, name: "E2E Study Group", ownerId: users.A.id,
      memberIds: [users.A.id, users.B.id], inviteCode: "E2ETEST", createdAt: now, messages: [], messageSequence: 0 }],
    folders: [], studyGuides: [], quizAttempts: [], generationJobs: [], setLikes: [], reports: [],
    pointTransactions: [], matchRounds: [], sprintRounds: [], adminAudit: [],
  };
}

export async function resetDatabase(migrate = false) {
  const sql = postgres(loadTestEnvironment(), { ssl: false, max: 1, connect_timeout: 5 });
  try {
    const [identity] = await sql`select current_database() as name, inet_server_addr()::text as address, current_setting('server_encoding') as encoding`;
    if (identity.name !== "notedeck_e2e" || !["127.0.0.1/32", "127.0.0.1", "::1/128", "::1"].includes(identity.address)) {
      throw new Error("Refusing to reset a non-local or non-E2E database.");
    }
    if (identity.encoding !== "UTF8") throw new Error("The E2E database must use UTF-8 encoding.");
    if (migrate) {
      // Local substitute for the Supabase bucket catalog used by the avatar migration.
      await sql.unsafe(`create schema if not exists storage;
        create table if not exists storage.buckets (id text primary key, name text, public boolean,
          file_size_limit bigint, allowed_mime_types text[]);`);
      for (const name of ["study-store", "study-records", "study-publications", "study-likes", "study-saves-reports", "group-chat", "study-performance", "profile-avatars"]) {
        await sql.unsafe(await readFile(new URL(`../server/sql/${name}.sql`, import.meta.url), "utf8"));
      }
    }
    const state = seedState();
    const records = storageRecords(state);
    await sql.begin(async tx => {
      await tx`select id from notedeck_private.study_store where id = 1 for update`;
      await tx`delete from notedeck_private.study_records`;
      await tx`delete from notedeck_private.user_avatars`;
      for (const record of records) {
        await tx`insert into notedeck_private.study_records (collection, record_id, ordinal, payload)
          values (${record.collection}, ${record.record_id}, ${record.ordinal}, ${tx.json(record.payload as postgres.JSONValue)})`;
      }
      await tx`update notedeck_private.study_store set collections = ${Object.keys(state)}, revision = revision + 1 where id = 1`;
    });
  } finally { await sql.end(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await resetDatabase(true);
  console.log("Local E2E database seeded.");
}
