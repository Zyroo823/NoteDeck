import type { MockTestType } from "../lib/quizFormat";
import type { AssessmentAnswer, AssessmentQuestion } from "./assessment";
import type { AvatarAppearance } from "./api";

export const GROUP_MOCK_BONUSES = [30, 20, 10] as const;
export const GROUP_MOCK_MIN_PLAYERS = 2;
export const GROUP_MOCK_MAX_MINUTES = 90;

export type GroupMockAction =
  | { action: "create"; setId: string; mockTestType: MockTestType; minutes: number }
  | { action: "join" | "start" | "cancel"; roundId: string }
  | { action: "submit"; roundId: string; answers: AssessmentAnswer[] };

export interface GroupMockRank {
  userId: string;
  rank: number;
  score: number;
  elapsedMs: number;
  bonus: number;
}

export interface GroupMockView {
  id: string;
  setTitle: string;
  mockTestType: MockTestType;
  minutes: number;
  status: "lobby" | "running" | "closed";
  remainingMs: number;
  participantCount: number;
  submissionCount: number;
  joined: boolean;
  submitted: boolean;
  questions?: AssessmentQuestion[];
  leaderboard?: (GroupMockRank & { name: string } & AvatarAppearance)[];
}
