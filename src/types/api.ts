import type { StudyCoverage, StudyGuideContent } from "@/src/lib/schemas";
import type { SprintEligibility } from "@/src/lib/sprint/eligibility";
import type { StudyCardItem } from "@/src/lib/studyLogic";
import type { MockTestType } from "@/src/lib/quizFormat";
import type { LikeState, MaterialKind, Publications, SavedFrom } from "./discovery";

export interface AvatarAppearance {
  avatarId?: string;
  frameId?: string;
  avatarUrl?: string;
}

export interface AuthUser extends AvatarAppearance {
  id: string;
  name: string;
  email: string;
  role?: "admin" | "user";
  hasPassword?: boolean;
  hasGoogle?: boolean;
}

export interface LearningVideo {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  duration: string;
  embeddable: boolean;
}

export interface LearningVideoResults {
  query: string;
  videos: LearningVideo[];
  expiresAt: string;
}

export interface JumpBackInItem {
  id: string;
  title: string;
  cardCount: number;
  lastScorePct: number | null;
  lastAssessmentLabel?: string;
  lastAssessmentMode?: "test" | "mock" | "match";
  updatedAt: string;
}

export interface RecentActivityItem {
  kind: "set" | "guide";
  id: string;
  title: string;
  cardCount: number;
  updatedAt: string;
}

export interface LibrarySetSummary {
  id: string;
  folderId: string | null;
  title: string;
  savedFrom?: SavedFrom;
  sourceType: "manual" | "ai" | "audio";
  cardCount: number;
  canMatch?: boolean;
  sprintEligibility?: SprintEligibility;
  canStartTest?: boolean;
  canMockTest?: boolean;
  practiceQuestionCount?: number;
  mockQuestionCount?: number;
  publicLikes?: Partial<Record<MaterialKind, LikeState>>;
  createdAt: string;
  updatedAt: string;
}

export interface LibraryGuideSummary {
  id: string;
  folderId: string | null;
  setId: string | null;
  title: string;
  conceptCount: number;
  termCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface FolderSummary {
  id: string;
  name: string;
}

export interface StudyGroupSummary {
  id: string;
  name: string;
  isOwner: boolean;
  memberCount: number;
}

export interface StudyGroupDetail extends StudyGroupSummary {
  inviteCode?: string;
  members: ({ id: string; name: string; isOwner: boolean } & AvatarAppearance)[];
}

export interface GroupMessageQuote {
  id: string;
  senderName: string;
  text: string;
  unavailable?: boolean;
}

export interface GroupMessage extends AvatarAppearance {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  createdAt: string;
  reported: boolean;
  deletedAt?: string;
  editedAt?: string;
  reply?: GroupMessageQuote;
  pinned?: boolean;
  reactions?: { emoji: import("../lib/groupChat").GroupReactionEmoji; names: string[]; own: boolean }[];
}

export interface GroupMessagePage {
  messages: GroupMessage[];
  olderCursor: string | null;
  pinned: GroupMessageQuote[];
  typing: string[];
}

export type GroupMessageNotification = Pick<GroupMessage, "id" | "senderId" | "senderName" | "text" | "createdAt" | "avatarId" | "frameId" | "avatarUrl"> & {
  groupId: string;
  groupName: string;
};

export interface GroupMessageNotificationPage {
  cursor: Record<string, number>;
  notifications: GroupMessageNotification[];
}

export interface GroupMessageReport {
  groupId: string;
  groupName: string;
  messageId: string;
  senderName: string;
  text: string;
  createdAt: string;
  reportCount: number;
}

export interface QuizAttemptSummary {
  label: string;
  attemptType: "set_test" | "practice_test" | "mock_test" | "match";
  verified: boolean;
  id: string;
  score: number;
  total: number;
  createdAt: string;
}

export interface StudyNotification {
  id: string;
  kind: "quiz" | "generation-saved" | "generation-failed";
  title: string;
  description: string;
  createdAt: string;
  read: boolean;
  setId?: string;
  assessmentMode?: "test" | "mock" | "match";
}

export interface NotificationInbox {
  notifications: StudyNotification[];
  unreadCount: number;
}

export interface StudySetDetail {
  set: {
    id: string;
    title: string;
    savedFrom?: SavedFrom;
    practiceQuestionCount?: number;
    sourceType: "manual" | "ai" | "audio";
    publications?: Publications;
    publicLikes?: Partial<Record<MaterialKind, LikeState>>;
    hasGeneratedTest: boolean;
    hasMockTest?: boolean;
    practiceQuizReady?: boolean;
    mockQuizReady?: boolean;
    readyMockTypes?: MockTestType[];
    pendingMockType?: MockTestType;
    identificationTermCount?: number;
    coverage?: StudyCoverage;
    createdAt: string;
    updatedAt: string;
  };
  creatorName: string;
  cards: StudyCardItem[];
  linkedGuideId: string | null;
  attempts: QuizAttemptSummary[];
}

export interface StudyChatTurn {
  id: string;
  question: string;
  answer: string;
  createdAt: string;
}

export interface StudyGuideDetail {
  id: string;
  setId: string | null;
  title: string;
  content: StudyGuideContent;
  createdAt: string;
  updatedAt: string;
}
