import { randomUUID } from "node:crypto";
import { z } from "zod";
import { MIN_IDENTIFICATION_TERMS, MOCK_QUESTIONS, MOCK_TEST_TYPES, type MockTestType } from "../src/lib/quizFormat";
import { GROUP_MOCK_BONUSES, GROUP_MOCK_MAX_MINUTES, GROUP_MOCK_MIN_PLAYERS, type GroupMockRank, type GroupMockView } from "../src/types/groupMock";
import { AssessmentError, checkedAssessmentAnswers, issueGeneratedTest, publicAssessmentQuestions, type IssuedAttempt } from "./assessments";
import { assessmentSource, identificationTermCount, type MockTest } from "./generated-test";
import type { DatabaseState, StudyGroupRecord } from "./store";
import { creditStudyReward } from "./wallet";
import { resolveEquipped } from "../src/lib/cosmeticCatalog";
import { avatarImageUrl } from "./avatar-storage";

interface Entrant {
  userId: string;
  submission?: { score: number; at: number };
}

export interface GroupMockRound {
  id: string;
  setId: string;
  setTitle: string;
  mockTestType: MockTestType;
  minutes: number;
  startedAt?: number;
  entrants: Entrant[];
  questions: IssuedAttempt["questions"];
  leaderboard?: GroupMockRank[];
}

const roundId = z.uuid();
const command = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("create"), setId: z.string().min(1).max(256),
    mockTestType: z.enum(MOCK_TEST_TYPES), minutes: z.number().int().min(1).max(GROUP_MOCK_MAX_MINUTES),
  }),
  z.strictObject({ action: z.literal("join"), roundId }),
  z.strictObject({ action: z.literal("start"), roundId }),
  z.strictObject({ action: z.literal("cancel"), roundId }),
  z.strictObject({ action: z.literal("submit"), roundId, answers: z.array(z.unknown()).max(MOCK_QUESTIONS) }),
]);

type GroupMockCommand = z.infer<typeof command>;

export function parseGroupMockAction(body: unknown): GroupMockCommand {
  const input = command.safeParse(body);
  if (!input.success) throw new AssessmentError(400, "Choose a valid group Mock Test action.");
  return input.data;
}

function requireOwner(group: StudyGroupRecord, userId: string) {
  if (group.ownerId !== userId) throw new AssessmentError(403, "Only the group owner can manage this round.");
}

export function groupMockMaterial(db: DatabaseState, group: StudyGroupRecord, userId: string, action: Extract<GroupMockCommand, { action: "create" }>) {
  requireOwner(group, userId);
  if (group.mockRound && !group.mockRound.leaderboard) throw new AssessmentError(409, "This group already has a Mock Test round.");
  const set = db.studySets.find(entry => entry.userId === userId && entry.id === action.setId);
  if (!set) throw new AssessmentError(404, "Study set not found.");
  if (action.mockTestType === "identification" && identificationTermCount(set, db.cards) < MIN_IDENTIFICATION_TERMS) {
    throw new AssessmentError(422, `All Identification requires at least ${MIN_IDENTIFICATION_TERMS} distinct flashcard terms with definitions.`);
  }
  const source = assessmentSource(set, db.cards);
  if (!source) throw new AssessmentError(422, "Add at least one complete term and definition or readable study notes.");
  return { set, source };
}

export function closeGroupMock(db: DatabaseState, group: StudyGroupRecord, now: number) {
  const round = group.mockRound;
  if (!round || round.startedAt === undefined || round.leaderboard) return false;
  const endsAt = round.startedAt + round.minutes * 60_000;
  if (now < endsAt && round.entrants.some(entry => !entry.submission && group.memberIds.includes(entry.userId))) return false;

  const results = round.entrants
    .flatMap(({ userId, submission }) => submission ? [{ userId, ...submission }] : [])
    .sort((a, b) => b.score - a.score || a.at - b.at || a.userId.localeCompare(b.userId));
  const startedAt = round.startedAt;
  const createdAt = new Date(Math.min(now, endsAt)).toISOString();
  round.leaderboard = results.map(({ userId, score, at }, index) => {
    const reward = GROUP_MOCK_BONUSES[index] ?? 0;
    const bonus = reward ? creditStudyReward(db.pointTransactions ??= [], {
      id: `group-mock:${round.id}:${userId}`, userId, sourceId: round.id, kind: "group_mock_bonus",
      setId: round.setId, createdAt,
    }, reward).points : 0;
    return { userId, rank: index + 1, score, elapsedMs: at - startedAt, bonus };
  });
  return true;
}

export function groupMockView(db: DatabaseState, group: StudyGroupRecord, userId: string, now: number, includeQuestions: boolean): GroupMockView | null {
  const round = group.mockRound;
  if (!round) return null;
  const status = round.leaderboard ? "closed" : round.startedAt === undefined ? "lobby" : "running";
  const entrants = status === "lobby" ? round.entrants.filter(entry => group.memberIds.includes(entry.userId)) : round.entrants;
  const entrant = entrants.find(entry => entry.userId === userId);
  const users = round.leaderboard ? new Map(db.users.map(user => [user.id, user])) : undefined;
  return {
    id: round.id, setTitle: round.setTitle, mockTestType: round.mockTestType, minutes: round.minutes, status,
    remainingMs: status === "running" ? Math.max(0, round.startedAt! + round.minutes * 60_000 - now) : 0,
    participantCount: entrants.length, submissionCount: entrants.filter(entry => entry.submission).length,
    joined: Boolean(entrant), submitted: Boolean(entrant?.submission),
    ...(includeQuestions && status === "running" && entrant && !entrant.submission
      ? { questions: publicAssessmentQuestions(round.questions) } : {}),
    ...(round.leaderboard ? { leaderboard: round.leaderboard.map(row => {
      const user = users?.get(row.userId);
      const equipped = resolveEquipped(user?.equippedCosmetics);
      return { ...row, name: user?.name ?? "Former member", avatarId: equipped.avatar, frameId: equipped.frame,
        avatarUrl: group.memberIds.includes(row.userId) ? avatarImageUrl(user?.avatarUrl) : undefined };
    }) } : {}),
  };
}

export function updateGroupMock(db: DatabaseState, group: StudyGroupRecord, userId: string, action: GroupMockCommand, now: number,
  prepared?: { source: string; questions: MockTest },
) {
  const round = group.mockRound;
  if (action.action === "create") {
    const { set, source } = groupMockMaterial(db, group, userId, action);
    if (!prepared || source !== prepared.source) throw new AssessmentError(409, "Your study material changed. Open the lobby again.");
    group.mockRound = {
      id: randomUUID(), setId: set.id, setTitle: set.title, mockTestType: action.mockTestType,
      minutes: action.minutes, entrants: [], questions: issueGeneratedTest(prepared.questions),
    };
    return true;
  }

  if (!round || round.id !== action.roundId) throw new AssessmentError(409, "This round has changed. Open the current round.");
  const entrant = round.entrants.find(entry => entry.userId === userId);
  if (action.action === "submit") {
    if (!entrant) throw new AssessmentError(403, "Join the lobby before the round starts to submit answers.");
    if (entrant.submission) return false;
    if (round.startedAt === undefined || round.leaderboard || now >= round.startedAt + round.minutes * 60_000) {
      throw new AssessmentError(409, "This round is closed for submissions.");
    }
    const answers = checkedAssessmentAnswers(round.questions, { answers: action.answers });
    entrant.submission = {
      score: answers.filter((answer, index) => answer.choiceId === round.questions[index].correctChoiceId).length,
      at: now,
    };
    return true;
  }

  if (round.startedAt !== undefined) throw new AssessmentError(409, "The lobby has already closed.");
  if (action.action === "join") {
    if (entrant) return false;
    round.entrants.push({ userId });
    return true;
  }
  requireOwner(group, userId);
  if (action.action === "cancel") {
    delete group.mockRound;
    return true;
  }
  const members = round.entrants.filter(entry => group.memberIds.includes(entry.userId));
  if (members.length < GROUP_MOCK_MIN_PLAYERS) throw new AssessmentError(409, "At least two members must join before the round can start.");
  round.entrants = members;
  round.startedAt = now;
  return true;
}
