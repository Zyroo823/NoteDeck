import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { createCourse, nextSection } from "../src/lib/sprint/course";
import { physics } from "../src/lib/sprint/physics";
import { prepareSprintSet, sprintEligibilityMessage } from "../src/lib/sprint/eligibility";
import { createSprintQuestions } from "../src/lib/sprint/questions";
import type { IssuedSprintGate, IssuedSprintRound, SprintReceipt } from "../src/types/sprint";
import { AssessmentError } from "./assessments";
import type { openStudyData } from "./study-data";
import { creditStudyReward } from "./wallet";

type StudyData = ReturnType<typeof openStudyData>["data"];
const lifetimeMs = 30 * 60_000;
const startSchema = z.object({ setId: z.string().min(1).max(256), updatedAt: z.string().max(64).optional() });
const finishSchema = z.object({ answers: z.array(z.object({
  gateIndex: z.number().int().nonnegative(), choiceId: z.string().uuid(), clientTimeMs: z.number().int().nonnegative(),
})).max(512) });

interface GateKey {
  choiceIds: [string, string, string];
  correctId: string;
  promptId: number;
  minTimeMs: number;
}

export interface SprintRoundRecord {
  id: string;
  userId: string;
  setId: string;
  startedAt: string;
  finishedAt?: string;
  keys: GateKey[];
  receipt?: SprintReceipt;
}

export function startSprintRound(data: StudyData, userId: string, body: unknown, now = Date.now()) {
  const input = startSchema.safeParse(body);
  if (!input.success) throw new AssessmentError(400, "Choose a study set.");
  const set = data.studySets.find(row => row.id === input.data.setId && row.userId === userId);
  if (!set) throw new AssessmentError(404, "Study set not found.");
  if (input.data.updatedAt && input.data.updatedAt !== set.updatedAt) {
    throw new AssessmentError(409, "This set changed. Reload it before starting.");
  }
  const cards = data.cards.filter(card => card.setId === set.id).sort((a,b) => a.position - b.position);
  const deck = prepareSprintSet(cards);
  if (deck.eligibility.problem) throw new AssessmentError(409, sprintEligibilityMessage(deck.eligibility.problem)!);
  // A fourth start retires the oldest abandoned round, as in Match.
  const open = data.sprintRounds.filter(r => !r.finishedAt && now - Date.parse(r.startedAt) < lifetimeMs);
  const retiredIds = new Set(open.slice(0, Math.max(0, open.length - 2)).map(r => r.id));
  data.sprintRounds = data.sprintRounds.filter(r => r.finishedAt ||
    (!retiredIds.has(r.id) && now - Date.parse(r.startedAt) < lifetimeMs));
  const entropy = randomBytes(8);
  const seed = entropy.readUInt32LE(0);
  const questionAt = createSprintQuestions(deck, entropy.readUInt32LE(4));
  const roundId = randomUUID();
  const gates: IssuedSprintGate[] = [];
  const keys: GateKey[] = [];
  const promptIds = new Map(deck.prompts.map((prompt, index) => [prompt.text, index]));
  let cursor = createCourse(seed);
  // Even a runner traveling constantly at maximum speed cannot reach any later gate in time.
  while (cursor.nextStart <= physics.maxSpeed * lifetimeMs / 1000) {
    const { next, section } = nextSection(cursor, i => questionAt(i).readSeconds);
    cursor = next;
    if (section.kind !== "gate") continue;
    const question = questionAt(section.index);
    const choiceIds: GateKey["choiceIds"] = [randomUUID(), randomUUID(), randomUUID()];
    keys.push({ choiceIds, correctId: choiceIds[question.correctLane + 1], promptId: promptIds.get(question.prompt)!,
      minTimeMs: Math.ceil(section.line / physics.maxSpeed * 1000) });
    gates.push({ prompt: question.prompt, choices: [...question.choices], readSeconds: question.readSeconds, choiceIds });
  }
  data.sprintRounds.push({ id: roundId, userId, setId: set.id, startedAt: new Date(now).toISOString(), keys });
  const view: IssuedSprintRound = { roundId, seed, gates };
  return { view, created: true };
}

export function finishSprintRound(data: StudyData, userId: string, id: string, body: unknown, now = Date.now()) {
  const round = data.sprintRounds.find(r => r.id === id && r.userId === userId);
  if (!round) throw new AssessmentError(404, "This Sprint round is no longer available.");
  if (round.receipt) return { view: round.receipt, created: false };
  const input = finishSchema.safeParse(body);
  if (!input.success) throw new AssessmentError(400, "Submit the ordered Sprint gate answers.");
  const age = now - Date.parse(round.startedAt);
  const answered = input.data.answers;
  const distinct = new Set<number>();
  let correct = 0;
  let reason: SprintReceipt["reason"] = "graded";
  if (age >= lifetimeMs) reason = "expired";
  else for (const [i, answer] of answered.entries()) {
    const key = round.keys[i];
    if (!key || answer.gateIndex !== i || !key.choiceIds.includes(answer.choiceId) ||
        (i > 0 && answer.clientTimeMs <= answered[i-1].clientTimeMs)) {
      reason = "invalid_answers";
      break;
    }
    if (age < key.minTimeMs) { reason = "too_fast"; break; }
    if (answer.choiceId === key.correctId) {
      distinct.add(key.promptId);
      correct++;
    }
  }
  const timestamp = new Date(now).toISOString();
  const graded = reason === "graded";
  const award = creditStudyReward(data.pointTransactions, { id: "sprint:" + id, userId, sourceId: id,
    kind: "sprint_reward", setId: round.setId, createdAt: timestamp }, graded ? Math.min(30, 3 * distinct.size) : 0);
  const receipt: SprintReceipt = { roundId: id, reason, ...award, reached: answered.length,
    correct: graded ? correct : 0, distinctCorrect: graded ? distinct.size : 0 };
  round.receipt = receipt;
  round.finishedAt = timestamp;
  round.keys = [];
  return { view: receipt, created: true };
}
