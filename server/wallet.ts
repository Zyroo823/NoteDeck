import { cosmeticCatalog, resolveEquipped } from "../src/lib/cosmeticCatalog";
import { z } from "zod";
import type { Cosmetic, PointTransaction, StudyProfile } from "../src/types/wallet";
import type { DatabaseState, QuizAttemptRecord, UserRecord } from "./store";
import { assessmentPointRewards, legacyMockPointRewards, DAILY_STUDY_POINT_LIMIT, POINTS_PER_MATCH_PAIR } from "../src/lib/studyPointPolicy";
import { MOCK_QUESTIONS } from "../src/lib/quizFormat";
import { avatarImageUrl } from "./avatar-storage";

export type PointTransactionRecord = PointTransaction & { userId: string };

const POINTS_PER_LEVEL = 100;
const cosmeticSelection = z.strictObject({ itemId: z.string().max(80) });
const defaultSelection = z.strictObject({ reset: z.enum(["cover", "frame"]) });

export class WalletError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export function pointsEarnedForAttempt(transactions: PointTransactionRecord[], attemptId: string) {
  return transactions.find(transaction => transaction.kind !== "purchase" && transaction.sourceId === attemptId)?.amount ?? 0;
}

export function rewardAssessment(transactions: PointTransactionRecord[], attempt: QuizAttemptRecord): number {
  const source = attempt.evidence?.issued.source;
  if (source !== "generated-test" && source !== "mock-test" && source !== "match") return 0;
  const rewardId = `assessment:${attempt.id}`;
  const existing = transactions.find(transaction => transaction.id === rewardId);
  if (existing) return existing.amount;

  const mock = source === "mock-test";
  const kind = source === "match" ? "match_reward" : mock ? "mock_test_reward" : "test_reward";
  const rewards = mock && attempt.total < MOCK_QUESTIONS ? legacyMockPointRewards : assessmentPointRewards[mock ? "mock" : "test"];
  const { completion, accuracy, perfect } = rewards;
  const fullReward = source === "match" ? attempt.score * POINTS_PER_MATCH_PAIR : completion + Math.floor(attempt.score * accuracy / attempt.total)
    + (attempt.score === attempt.total ? perfect : 0);
  const bankSize = attempt.evidence?.issued.bankSize;
  const reward = bankSize && bankSize > attempt.total ? Math.floor(fullReward * attempt.total / bankSize) : fullReward;
  return creditStudyReward(transactions, {
    id: rewardId, userId: attempt.userId, sourceId: attempt.id, kind,
    setId: attempt.setId, createdAt: attempt.createdAt,
  }, reward).points;
}

type RewardEntry = Omit<Extract<PointTransaction, { setId: string }>, "amount"> & { userId: string };

export function creditStudyReward(transactions: PointTransactionRecord[], record: RewardEntry, reward: number) {
  const day = record.createdAt.slice(0, 10);
  let earnedToday = 0;
  let earnedForSetAndMode = 0;
  for (const entry of transactions) {
    if (entry.userId !== record.userId || entry.kind === "purchase" || !entry.createdAt.startsWith(day)) continue;
    earnedToday += entry.amount;
    if (entry.kind !== record.kind) continue;
    const sameReward = record.kind === "group_mock_bonus" ? entry.sourceId === record.sourceId : entry.setId === record.setId;
    if (sameReward) earnedForSetAndMode += entry.amount;
  }
  const remainingBeforeAward = Math.max(0, DAILY_STUDY_POINT_LIMIT - earnedToday);
  const points = Math.max(0, Math.min(reward - earnedForSetAndMode, remainingBeforeAward));
  if (points > 0) transactions.push({ ...record, amount: points });
  return { points, previousPoints: earnedForSetAndMode, remainingBeforeAward };
}

export function readWallet(db: Pick<DatabaseState, "pointTransactions">, userId: string): StudyProfile["wallet"] {
  const owned = (db.pointTransactions ?? []).filter(entry => entry.userId === userId);
  const availablePoints = owned.reduce((sum, entry) => sum + entry.amount, 0);
  const lifetimePoints = owned.reduce((sum, entry) => sum + (entry.kind === "purchase" ? 0 : entry.amount), 0);
  return {
    availablePoints, lifetimePoints, level: 1 + Math.floor(lifetimePoints / POINTS_PER_LEVEL),
    pointsToNextLevel: POINTS_PER_LEVEL - lifetimePoints % POINTS_PER_LEVEL,
    transactions: owned.slice().reverse().sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ userId, ...entry }) => entry),
  };
}

function ownsCosmetic(wallet: StudyProfile["wallet"], item: Cosmetic) {
  return item.price === 0 || wallet.transactions.some(entry => entry.kind === "purchase" && entry.sourceId === item.id);
}

export function studyProfile(db: DatabaseState, user: UserRecord): StudyProfile {
  const wallet = readWallet(db, user.id);
  return {
    name: user.name, wallet, avatarUrl: avatarImageUrl(user.avatarUrl),
    cosmetics: cosmeticCatalog.map(item => ({ ...item, owned: ownsCosmetic(wallet, item) })),
    equipped: resolveEquipped(user.equippedCosmetics),
  };
}

function requestedCosmetic(input: unknown) {
  const parsed = cosmeticSelection.safeParse(input);
  if (!parsed.success) throw new WalletError(400, "Choose one cosmetic item.");
  const item = cosmeticCatalog.find(entry => entry.id === parsed.data.itemId);
  if (!item) throw new WalletError(404, "Cosmetic not found.");
  return item;
}

export function purchaseCosmetic(db: DatabaseState, user: UserRecord, input: unknown): boolean {
  const item = requestedCosmetic(input);
  const wallet = readWallet(db, user.id);
  if (ownsCosmetic(wallet, item)) return false;
  if (wallet.availablePoints < item.price) throw new WalletError(409, "You need more available Study Points for this item.");
  (db.pointTransactions ??= []).push({
    id: `purchase:${user.id}:${item.id}`, userId: user.id, sourceId: item.id,
    kind: "purchase", itemName: item.name, amount: -item.price, createdAt: new Date().toISOString(),
  });
  return true;
}

export function equipCosmetic(db: DatabaseState, user: UserRecord, input: unknown): boolean {
  const defaults = defaultSelection.safeParse(input);
  if (defaults.success) {
    const kind = defaults.data.reset;
    if (!user.equippedCosmetics?.[kind]) return false;
    delete user.equippedCosmetics[kind];
    return true;
  }
  const item = requestedCosmetic(input);
  if (!ownsCosmetic(readWallet(db, user.id), item)) throw new WalletError(403, "Buy or unlock this item before equipping it.");
  if (user.equippedCosmetics?.[item.kind] === item.id) return false;
  (user.equippedCosmetics ??= {})[item.kind] = item.id;
  return true;
}
