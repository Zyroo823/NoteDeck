export type CosmeticKind = "avatar" | "cover" | "frame";
export type EquippedCosmetics = Partial<Record<CosmeticKind, string>>;

export interface Cosmetic {
  collection: string;
  renderer: string;
  id: string;
  name: string;
  kind: CosmeticKind;
  price: number;
}

interface PointEntry {
  id: string;
  sourceId: string;
  createdAt: string;
  amount: number;
}

export type PointTransaction = PointEntry & (
  | { kind: "test_reward" | "mock_test_reward" | "match_reward" | "sprint_reward" | "group_mock_bonus"; setId: string }
  | { kind: "purchase"; itemName: string }
);

export interface StudyProfile {
  name: string;
  avatarUrl?: string;
  wallet: {
    availablePoints: number;
    lifetimePoints: number;
    level: number;
    pointsToNextLevel: number;
    transactions: PointTransaction[];
  };
  cosmetics: (Cosmetic & { owned: boolean })[];
  equipped: EquippedCosmetics;
}
