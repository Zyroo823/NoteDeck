import type { CosmeticKind, StudyProfile } from "../types/wallet";

export function shopItems(profile: StudyProfile, kind: CosmeticKind, collection: string) {
  const balance = profile.wallet.availablePoints;
  const items = profile.cosmetics.filter(item => item.kind === kind && (collection === "All" || item.collection === collection));
  const rank = (item: typeof items[number]) => {
    if (item.id === profile.equipped[kind]) return 0;
    if (item.owned) return 1;
    if (item.price <= balance) return 2;
    return 3;
  };
  return items.sort((a, b) => rank(a) - rank(b) || a.price - b.price || a.name.localeCompare(b.name));
}
