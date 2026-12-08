import type { Cosmetic, CosmeticKind, EquippedCosmetics } from "../types/wallet";

export const cosmeticCatalog: readonly Cosmetic[] = [
  { id: "ink", renderer: "ink", collection: "Originals", kind: "avatar", name: "Ink", price: 0 },
  { id: "jade", renderer: "jade", collection: "Originals", kind: "avatar", name: "Jade", price: 0 },
  { id: "gold", renderer: "gold", collection: "Originals", kind: "avatar", name: "Gold", price: 0 },
  { id: "orbit", renderer: "orbit", collection: "Originals", kind: "avatar", name: "Orbit", price: 100 },
  { id: "bloom", renderer: "bloom", collection: "Originals", kind: "avatar", name: "Bloom", price: 125 },
  { id: "flare", renderer: "flare", collection: "Originals", kind: "avatar", name: "Flare", price: 150 },
  { id: "afterglow", renderer: "afterglow", collection: "Originals", kind: "cover", name: "Afterglow", price: 130 },
  { id: "moonrise", renderer: "moonrise", collection: "Originals", kind: "cover", name: "Moonrise", price: 30 },
  { id: "ridgeline", renderer: "ridgeline", collection: "Originals", kind: "cover", name: "Ridgeline", price: 90 },
  { id: "halo", renderer: "halo", collection: "Originals", kind: "frame", name: "Halo", price: 175 },
  { id: "sea-glass", renderer: "sea-glass", collection: "Originals", kind: "frame", name: "Sea Glass", price: 45 },
  { id: "midnight-crossline", renderer: "crossline", collection: "Midnight Grid", kind: "cover", name: "Crossline", price: 90 },
  { id: "midnight-orbitals", renderer: "orbitals", collection: "Midnight Grid", kind: "frame", name: "Orbitals", price: 100 },
  { id: "midnight-graph", renderer: "graph", collection: "Midnight Grid", kind: "avatar", name: "Graph", price: 40 },
  { id: "studio-cutout", renderer: "cutout", collection: "Studio", kind: "cover", name: "Cutout", price: 150 },
  { id: "studio-offset", renderer: "offset", collection: "Studio", kind: "frame", name: "Offset", price: 90 },
  { id: "studio-block", renderer: "block", collection: "Studio", kind: "avatar", name: "Block", price: 45 },
  { id: "terminal-listing", renderer: "listing", collection: "Terminal", kind: "cover", name: "Listing", price: 100 },
  { id: "terminal-brackets", renderer: "brackets", collection: "Terminal", kind: "frame", name: "Brackets", price: 45 },
  { id: "terminal-caret", renderer: "caret", collection: "Terminal", kind: "avatar", name: "Caret", price: 90 },
  { id: "contour-watershed", renderer: "watershed", collection: "Contour", kind: "cover", name: "Watershed", price: 175 },
  { id: "contour-intervals", renderer: "intervals", collection: "Contour", kind: "frame", name: "Intervals", price: 150 },
  { id: "contour-basin", renderer: "basin", collection: "Contour", kind: "avatar", name: "Basin", price: 175 },
  { id: "glasshouse-headland", renderer: "headland", collection: "Glasshouse", kind: "cover", name: "Headland", price: 45 },
  { id: "glasshouse-aperture", renderer: "aperture", collection: "Glasshouse", kind: "frame", name: "Aperture", price: 110 },
  { id: "glasshouse-pane", renderer: "pane", collection: "Glasshouse", kind: "avatar", name: "Pane", price: 100 },
];

export function cosmeticFor(kind: CosmeticKind, id?: string) {
  return cosmeticCatalog.find(item => item.kind === kind && item.id === id);
}

export function resolveEquipped(stored: EquippedCosmetics = {}): EquippedCosmetics {
  const equipped: EquippedCosmetics = { avatar: cosmeticFor("avatar", stored.avatar)?.id ?? "ink" };
  for (const kind of ["cover", "frame"] as const) {
    const item = cosmeticFor(kind, stored[kind]);
    if (item) equipped[kind] = item.id;
  }
  return equipped;
}
