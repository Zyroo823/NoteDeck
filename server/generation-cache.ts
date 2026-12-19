import { createHash } from "node:crypto";
import type { GenerationPreferences } from "../src/lib/schemas";
import type { GenerationJobRecord } from "./store";

type CachedGeneration = Pick<GenerationJobRecord, "studySource" | "previewResult" | "generatedTest" | "practiceQuizVersion">;
const entries = new Map<string, { userId: string; expires: number; bytes: number; value: CachedGeneration }>();
const TTL = 30 * 60_000;
const MAX_BYTES = 8 * 1024 * 1024;

export function generationCacheKey(userId: string, files: { originalname: string; buffer: Buffer }[], preferences: GenerationPreferences) {
  const hash = createHash("sha256");
  hash.update(JSON.stringify([userId, preferences.generationLanguage, preferences.generationDifficulty, files.map(file => [file.originalname, file.buffer.length])]));
  for (const file of files) hash.update(file.buffer);
  return hash.digest("hex");
}

export function readGenerationCache(userId: string, key: string, now = Date.now()) {
  for (const [id, entry] of entries) if (entry.expires <= now) entries.delete(id);
  const entry = entries.get(key);
  return entry?.userId === userId ? structuredClone(entry.value) : undefined;
}

export function saveGenerationCache(userId: string, key: string, value: CachedGeneration, now = Date.now()) {
  if (!value.previewResult?.coverage || !value.generatedTest || !value.studySource || value.previewResult.coverage.files.some(file => file.skipped?.some(term => term.reason === "unverified source concept"))) return;
  readGenerationCache(userId, key, now);
  const bytes = Buffer.byteLength(JSON.stringify(value));
  if (bytes > MAX_BYTES) return;
  entries.delete(key);
  let total = [...entries.values()].reduce((sum, entry) => sum + entry.bytes, 0);
  for (const [id, entry] of entries) {
    if (entries.size < 8 && total + bytes <= MAX_BYTES) break;
    total -= entry.bytes;
    entries.delete(id);
  }
  entries.set(key, { userId, expires: now + TTL, bytes, value: structuredClone(value) });
}

export function clearGenerationCache(userId: string) {
  for (const [key, entry] of entries) if (entry.userId === userId) entries.delete(key);
}
