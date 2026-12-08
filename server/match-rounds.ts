import { createHash, randomUUID } from "node:crypto";
import { matchFinishSchema, matchStartSchema } from "../src/lib/schemas";
import { createMatchTiles } from "../src/lib/matchRound";
import { scoreRound } from "../src/lib/matchScoring";
import { DAILY_STUDY_POINT_LIMIT } from "../src/lib/studyPointPolicy";
import { AssessmentError } from "./assessments";
import type { openStudyData } from "./study-data";
import { readWallet } from "./wallet";

type StudyData = ReturnType<typeof openStudyData>["data"];
export const MIN_MS_PER_PAIR = 1000;
const ROUND_LIFETIME = 30 * 60_000;
type Reason = "ok" | "daily_cap" | "set_limit" | "small_set" | "too_fast" | "invalid_moves" | "expired" | "open_limit";
interface Receipt {
  points: number;
  roundPoints: number;
  bestCombo: number;
  awardedReason: Reason;
  balance: number;
  todayEarned: number;
  dailyCap: number;
}
export interface MatchRoundRecord {
  id: string;
  userId: string;
  setId: string;
  cardCount: number;
  startedAt: string;
  finishedAt?: string;
  status: "started" | "finished" | "rejected";
  tiles: { id: string; pairId: string }[];
  signature?: string;
  result?: Receipt;
  rejectReason?: Reason;
}

function limit(name: string, fallback: number) {
  const value = process.env[name]?.trim();
  if (!value || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

export function startRound(data: StudyData, userId: string, input: unknown, now = Date.now()) {
  const parsed = matchStartSchema.safeParse(input);
  if (!parsed.success) throw new AssessmentError(400, "Choose a study set.");
  const { setId } = parsed.data;
  if (!data.studySets.some(set => set.id === setId)) throw new AssessmentError(404, "Study set not found.");
  const cards = data.cards.filter(card => card.setId === setId);
  const pairs = new Map<string, string>();
  const tiles = createMatchTiles(cards).map(tile => {
    if (!pairs.has(tile.pairId)) pairs.set(tile.pairId, randomUUID());
    return { tileId: randomUUID(), pairId: pairs.get(tile.pairId)!, text: tile.text, kind: tile.kind };
  });
  if (!tiles.length) throw new AssessmentError(409, "Add at least three distinct card pairs to play Match.");
  const timestamp = new Date(now).toISOString();
  for (const round of data.matchRounds) {
    if (round.status === "started" && now - Date.parse(round.startedAt) >= ROUND_LIFETIME) {
      round.status = "rejected"; round.rejectReason = "expired"; round.finishedAt = timestamp;
    }
  }
  data.matchRounds = data.matchRounds.filter(r => now - Date.parse(r.finishedAt ?? r.startedAt) < 30 * 86400_000);
  const open = data.matchRounds.filter(r => r.status === "started");
  if (open.length >= 3) {
    open[0].status = "rejected"; open[0].rejectReason = "open_limit"; open[0].finishedAt = timestamp;
  }
  const roundId = randomUUID();
  data.matchRounds.push({ id: roundId, userId, setId, cardCount: cards.length, startedAt: timestamp, status: "started",
    tiles: tiles.map(t => ({id:t.tileId, pairId:t.pairId})) });
  return { view: { roundId, tiles }, created: true };
}

export function finishRound(data: StudyData, id: string, input: unknown, now = Date.now()) {
  const round = data.matchRounds.find(r => r.id === id);
  if (!round) throw new AssessmentError(404, "Round not found.");
  const parsed = matchFinishSchema.safeParse(input);
  if (!parsed.success) throw new AssessmentError(400, "Submit up to 60 tile pairs.");
  const signature = createHash("sha256").update(JSON.stringify(parsed.data.moves)).digest("hex");
  if (round.result) {
    if (round.signature !== signature) throw new AssessmentError(409, "This round is already closed.");
    return { view: round.result, created: false };
  }
  if (round.status !== "started") throw new AssessmentError(410, "This round is no longer available.");
  const timestamp = new Date(now).toISOString();
  const day = timestamp.slice(0,10);
  const earned = data.pointTransactions.filter(t => t.kind !== "purchase" && t.createdAt.startsWith(day));
  const todayEarned = earned.reduce((sum,t) => sum + t.amount, 0);
  const matchToday = earned.filter(t => t.kind === "match_reward");
  const matchEarned = matchToday.reduce((sum,t) => sum + t.amount, 0);
  const matchCap = limit("DAILY_MATCH_POINTS_CAP",300);
  const remaining = Math.max(0, Math.min(DAILY_STUDY_POINT_LIMIT-todayEarned, matchCap-matchEarned));
  const pairCount = round.tiles.length / 2;
  let score: ReturnType<typeof scoreRound> | undefined;
  let reason: Reason = "ok";
  try { score = scoreRound(round.tiles,parsed.data.moves); }
  catch { reason = "invalid_moves"; }
  const age = now - Date.parse(round.startedAt);
  if (age >= ROUND_LIFETIME) reason = "expired";
  else if (score?.matches !== pairCount) reason = "invalid_moves";
  else if (age < MIN_MS_PER_PAIR * pairCount) reason = "too_fast";
  else if (round.cardCount < 4) reason = "small_set";
  else if (matchToday.filter(t => t.kind === "match_reward" && t.setId === round.setId).length >= limit("MATCH_ROUNDS_PER_SET_PER_DAY",3)) reason = "set_limit";
  else if (remaining < score.points) reason = "daily_cap";
  const points = reason === "ok" || reason === "daily_cap" ? Math.min(score!.points,remaining) : 0;
  if (points > 0) data.pointTransactions.push({
    id: "match:"+id, userId: round.userId, sourceId:id, setId:round.setId, kind:"match_reward", amount:points, createdAt:timestamp,
  });
  round.status = reason === "expired" || reason === "invalid_moves" || reason === "too_fast" ? "rejected" : "finished";
  if (round.status === "rejected") round.rejectReason = reason;
  round.signature = signature;
  round.finishedAt = timestamp;
  round.result = { points, roundPoints:score?.points ?? 0, bestCombo:score?.bestCombo ?? 0, awardedReason:reason,
    balance:readWallet(data,round.userId).availablePoints, todayEarned:todayEarned+points, dailyCap:DAILY_STUDY_POINT_LIMIT };
  return { view:round.result, created:true };
}
