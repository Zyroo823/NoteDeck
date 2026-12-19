import assert from "node:assert/strict";
import test from "node:test";
import { recordChanges, recordSnapshot, restoreRecords, storageRecords } from "./record-storage";
import type { DatabaseState } from "./store";

test("record storage preserves multiple users and updates only changed rows", () => {
  const state: DatabaseState = {
    users: [{ id: "a", name: "A", email: "a@example.test", createdAt: "now" }, { id: "b", name: "B", email: "b@example.test", createdAt: "now" }],
    studySets: ["a", "b"].map(userId => ({ id: `set-${userId}`, userId, title: "Topic", sourceType: "manual", folderId: null, createdAt: "now", updatedAt: "now" })),
    cards: ["a", "b"].map(userId => ({ id: `card-${userId}`, setId: `set-${userId}`, term: "Term", definition: "Definition", position: 0, isStarred: false, masteryStatus: "new" })),
    studyGuides: [], quizAttempts: [], generationJobs: [],
    adminAudit: [{ actorId: "a", targetId: "b", action: "test", createdAt: "now" }],
  };
  const records = storageRecords(state);
  assert.deepEqual(restoreRecords(Object.keys(state) as (keyof DatabaseState)[], records), state);
  const snapshot = recordSnapshot(records);
  state.cards[0].definition = "Updated";
  let changes = recordChanges(snapshot, storageRecords(state));
  assert.deepEqual(changes.upserts.map(row => row.record_id), ["card-a"]);
  assert.deepEqual(changes.deletes, []);
  state.cards.pop();
  changes = recordChanges(changes.next, storageRecords(state));
  assert.deepEqual(changes.upserts, []);
  assert.deepEqual(changes.deletes, [{ collection: "cards", record_id: "card-b" }]);
  const full = recordSnapshot(records);
  state.cards = [records.find(record => record.record_id === "card-b")!.payload as unknown as DatabaseState["cards"][number]];
  changes = recordChanges(full, storageRecords(state, full));
  assert.deepEqual(changes.upserts, []);
  assert.deepEqual(changes.deletes, [{ collection: "cards", record_id: "card-a" }]);
});
