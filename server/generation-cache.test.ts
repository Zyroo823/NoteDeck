import assert from "node:assert/strict";
import test from "node:test";
import { generationCacheKey, readGenerationCache, saveGenerationCache, clearGenerationCache } from "./generation-cache";
import type { GenerationJobRecord } from "./store";

test("verified upload cache isolates accounts, settings and content and expires without modifying stored previews", () => {
  const file = { originalname: "lecture.docx", buffer: Buffer.from("source") };
  const preferences = { generationLanguage: "source", generationDifficulty: "medium" } as const;
  const key = generationCacheKey("owner", [file], preferences);
  assert.equal(key, generationCacheKey("owner", [file], preferences));
  assert.notEqual(key, generationCacheKey("other", [file], preferences));
  assert.notEqual(key, generationCacheKey("owner", [file], { ...preferences, generationDifficulty: "hard" }));
  assert.notEqual(key, generationCacheKey("owner", [{ ...file, buffer: Buffer.from("different") }], preferences));
  const value: Pick<GenerationJobRecord, "studySource" | "previewResult" | "generatedTest" | "practiceQuizVersion"> = {
    studySource: { text: "source", truncated: false },
    previewResult: { title: "Lecture", cards: [{ term: "Term", definition: "Meaning" }], study_guide: { summary: "Summary", key_concepts: [], important_terms: ["Term"] },
      coverage: { totalCards: 1, files: [{ name: file.originalname, kind: "section", count: 1, groups: [], noCards: [], duplicatesOnly: [], skipped: [] }] } },
    generatedTest: [{ prompt: "Question", choices: ["A", "B", "C", "D"], correctIndex: 0 }], practiceQuizVersion: 3,
  };
  saveGenerationCache("owner", key, value, 1000);
  assert.equal(readGenerationCache("other", key, 1001), undefined);
  const cached = readGenerationCache("owner", key, 1001)!;
  assert.deepEqual(cached, value);
  cached.previewResult!.cards[0].term = "Edited";
  assert.equal(readGenerationCache("owner", key, 1002)?.previewResult?.cards[0].term, "Term");
  assert.equal(readGenerationCache("owner", key, 1000 + 30 * 60_000), undefined);
  value.previewResult!.coverage!.files[0].skipped = [{ term: "Missing", unit: 1, reason: "unverified source concept" }];
  saveGenerationCache("owner", key, value, 2000);
  assert.equal(readGenerationCache("owner", key, 2001), undefined);
  value.previewResult!.coverage!.files[0].skipped = [];
  saveGenerationCache("owner", key, value, 3000);
  clearGenerationCache("owner");
  assert.equal(readGenerationCache("owner", key, 3001), undefined);
});
