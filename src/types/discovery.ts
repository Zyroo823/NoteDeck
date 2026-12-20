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
export interface PublicMaterial {
  id: string;
  kind: MaterialKind;
  title: string;
  owner: PublicProfile;
  itemCount: number;
  description: string;
  tags: string[];
}
export type DiscoveryResult = PublicMaterial | { id: string; kind: "users"; title: string; owner: PublicProfile; itemCount: number };
export interface PublicMaterialDetail extends PublicMaterial {
  cards?: { term: string; definition: string }[];
  questions?: { prompt: string; choices: string[] }[];
}
