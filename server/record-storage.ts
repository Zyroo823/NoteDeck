import type { DatabaseState } from "./store";

export type Collection = keyof DatabaseState;
export interface StoredRecord {
  collection: Collection;
  record_id: string;
  ordinal: number;
  payload: Record<string, unknown>;
}

export function storageRecords(state: DatabaseState, previous?: Map<string, string>): StoredRecord[] {
  return Object.entries(state).flatMap(([collection, rows]) => {
    if (rows === undefined) return [];
    if (!Array.isArray(rows)) throw new Error("Invalid storage collection.");
    const ids = new Set<string>();
    let ordinal = 0;
    return rows.map((payload: Record<string, unknown>, index) => {
      const record_id = collection === "adminAudit" ? String(index + 1) : payload.id;
      if (typeof record_id !== "string" || !record_id || ids.has(record_id)) {
        throw new Error("Invalid or duplicate storage record ID.");
      }
      ids.add(record_id);
      const identity = { collection: collection as Collection, record_id };
      const stored = previous?.get(recordKey(identity));
      const previousOrdinal = stored ? (JSON.parse(stored) as StoredRecord).ordinal : 0;
      ordinal = Math.max(ordinal + 1, previousOrdinal);
      return { ...identity, ordinal, payload };
    });
  });
}

export function recordKey(record: Pick<StoredRecord, "collection" | "record_id">) {
  return JSON.stringify([record.collection, record.record_id]);
}

export function recordSnapshot(records: StoredRecord[]) {
  return new Map(records.map(record => [recordKey(record), JSON.stringify(record)]));
}

export function recordChanges(previous: Map<string, string>, records: StoredRecord[]) {
  const next = recordSnapshot(records);
  return {
    upserts: records.filter(record => previous.get(recordKey(record)) !== next.get(recordKey(record))),
    deletes: [...previous.keys()].filter(key => !next.has(key)).map(key => {
      const [collection, record_id] = JSON.parse(key) as [Collection, string];
      return { collection, record_id };
    }),
    next,
  };
}

export function restoreRecords(collections: Collection[], records: StoredRecord[]): DatabaseState {
  const state = Object.fromEntries(collections.map(collection => [collection, [] as unknown[]]));
  for (const { collection, payload } of records) {
    if (!state[collection]) throw new Error("Unknown storage collection.");
    state[collection].push(payload);
  }
  return state as unknown as DatabaseState;
}
