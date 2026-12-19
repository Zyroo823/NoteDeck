import test from "node:test";
import assert from "node:assert/strict";
import {
  shuffleCards,
  tokenizeSafeMarkdown,
  validateUploadFiles,
  type StudyCardItem,
} from "./studyLogic";
import { aiGenerationOutputSchema } from "./schemas";

const sampleCards: StudyCardItem[] = [
  { id: "1", term: "VLAN 1", definition: "Default native VLAN on Cisco switches", position: 0 },
  { id: "2", term: "Trunk Port", definition: "Carries traffic for multiple VLANs over one link", position: 1 },
  { id: "3", term: "Access Port", definition: "Assigns traffic to a single configured VLAN", position: 2 },
  { id: "4", term: "802.1Q", definition: "IEEE standard for VLAN frame tagging", position: 3 },
  { id: "5", term: "Router-on-a-Stick", definition: "Uses subinterfaces to route between VLANs", position: 4 },
];

test("shuffleCards preserves all cards without mutating original array", () => {
  const originalIds = sampleCards.map((c) => c.id);
  const shuffled = shuffleCards(sampleCards);
  assert.equal(shuffled.length, sampleCards.length);
  assert.deepEqual(
    sampleCards.map((c) => c.id),
    originalIds
  );
  assert.deepEqual(
    shuffled.map((c) => c.id).sort(),
    [...originalIds].sort()
  );
});

test("validateUploadFiles enforces file count, size, extension, and MIME rules", () => {
  const ok = validateUploadFiles([
    { name: "notes.pdf", type: "application/pdf", size: 1024 },
    {
      name: "slides.pptx",
      type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      size: 2048,
    },
  ]);
  assert.equal(ok.valid, true);
  assert.equal(validateUploadFiles([{ name: "notes.docx", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: 1024 }]).valid, true);
  assert.equal(validateUploadFiles([{ name: "notes.docx", type: "application/pdf", size: 1024 }]).valid, false);

  const tooMany = validateUploadFiles([
    { name: "a.pdf", type: "application/pdf", size: 100 },
    { name: "b.pdf", type: "application/pdf", size: 100 },
    { name: "c.pdf", type: "application/pdf", size: 100 },
  ]);
  assert.equal(tooMany.valid, false);

  const tooBig = validateUploadFiles([
    { name: "huge.pdf", type: "application/pdf", size: 26 * 1024 * 1024 },
  ]);
  assert.equal(tooBig.valid, false);

  const badExt = validateUploadFiles([
    { name: "malware.exe", type: "application/octet-stream", size: 512 },
  ]);
  assert.equal(badExt.valid, false);
});

test("tokenizeSafeMarkdown strips HTML/XSS tags and preserves bold and inline code", () => {
  const tokens = tokenizeSafeMarkdown(
    'Use **VLAN trunking** with `switchport mode trunk` <script>alert(1)</script> safely.'
  );
  const combined = tokens.map((t) => t.value).join("");
  assert.equal(combined.includes("<script>"), false);
  assert.ok(tokens.some((t) => t.kind === "bold" && t.value === "VLAN trunking"));
  assert.ok(tokens.some((t) => t.kind === "code" && t.value === "switchport mode trunk"));
});

test("aiGenerationOutputSchema validates strict AI JSON shape", () => {
  const valid = aiGenerationOutputSchema.safeParse({
    title: "Cell Biology Basics",
    cards: [{ term: "Mitochondria", definition: "Organelle that produces ATP." }],
    study_guide: {
      summary: "Cells convert nutrients into ATP.",
      key_concepts: [{ heading: "Energy", bullets: ["ATP powers cellular work."] }],
      important_terms: ["Mitochondria", "ATP"],
    },
  });
  assert.equal(valid.success, true);

  const invalid = aiGenerationOutputSchema.safeParse({
    title: "",
    cards: [],
  });
  assert.equal(invalid.success, false);
});
