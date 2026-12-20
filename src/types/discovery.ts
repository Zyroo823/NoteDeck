import type { AvatarAppearance } from "./api";

export const materialKinds = ["flashcards", "practice", "mock"] as const;
export type MaterialKind = typeof materialKinds[number];
export const materialLabels: Record<MaterialKind, string> = {
  flashcards: "Flashcards", practice: "Practice Tests", mock: "Mock Tests",
};
export interface Publication {
  is_public: boolean;
  published_at: string | null;
  description: string;
  tags: string[];
}
export type Publications = Partial<Record<MaterialKind, Publication>>;
export interface PublicProfile extends AvatarAppearance {
  id: string;
  name: string;
}
export interface LikeState {
  likeCount: number;
  liked: boolean;
  canLike: boolean;
}
export interface SavedFrom {
  setId: string;
  kind: MaterialKind;
  ownerName: string;
}
export interface SaveState {
  saveCount: number;
  savedSetId?: string;
  canSave: boolean;
}
export const reportReasons = ["Inappropriate", "Spam", "Copyright", "Incorrect/misleading", "Other"] as const;
export type ReportReason = typeof reportReasons[number];
export type ReportTarget = MaterialKind | "users";
export interface PublicContentReport {
  id: string;
  reporterId: string;
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  note: string;
  status: "open" | "dismissed" | "unpublished";
  createdAt: string;
}
export interface AdminContentReport extends PublicContentReport {
  targetName: string;
}
export interface PublicProfilePage {
  profile: PublicProfile;
  joinedAt: string;
  totalLikes: number;
  reported: boolean;
  materials: PublicMaterial[];
}
export interface PublicMaterial extends LikeState {
  id: string;
  kind: MaterialKind;
  title: string;
  owner: PublicProfile;
  itemCount: number;
  description: string;
  tags: string[];
}
export type DiscoveryResult = PublicMaterial | { id: string; kind: "users"; title: string; owner: PublicProfile; itemCount: number };
export interface PublicMaterialDetail extends PublicMaterial, SaveState {
  reported: boolean;
  cards?: { term: string; definition: string }[];
  questions?: { prompt: string; choices: string[] }[];
}
export const leaderboardPeriods = ["week", "month", "all"] as const;
export type LeaderboardPeriod = typeof leaderboardPeriods[number];
export type LeaderboardType = MaterialKind | "all" | "creators";
export interface RankedMaterial extends PublicMaterial {
  rank: number;
  periodLikes: number;
}
export interface RankedCreator {
  rank: number;
  owner: PublicProfile;
  periodLikes: number;
  materialCount: number;
}
export interface LeaderboardPage {
  results: (RankedMaterial | RankedCreator)[];
  total: number;
}
