import { shuffleCards, type StudyCardItem } from "./studyLogic";
import { PAIRS_PER_ROUND } from "./matchScoring";

export interface MatchTile {
  id: string;
  pairId: string;
  kind: "term" | "definition";
  text: string;
}

type Card = Pick<StudyCardItem, "id" | "term" | "definition">;

function selectPairs(cards: readonly Card[], limit: number): Card[] {
  const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const neighbors = new Map<string, Map<string, Card>>();
  function connect(a: string, b: string, card: Card) {
    if (!neighbors.has(a)) neighbors.set(a, new Map());
    neighbors.get(a)!.set(b, card);
  }
  for (const card of cards) {
    const a = normalize(card.term), b = normalize(card.definition);
    if (!a || !b || a === b || neighbors.get(a)?.has(b)) continue;
    connect(a, b, card);
    connect(b, a, card);
  }

  // Labels are vertices, cards are edges. An alternating path trades earlier
  // picks for one extra pair when a shared label would otherwise waste a slot.
  const partner = new Map<string, string>();
  function extend(label: string, path: Set<string>): boolean {
    for (const next of neighbors.get(label)!.keys()) {
      if (path.has(next)) continue;
      const previous = partner.get(next);
      if (previous !== undefined) {
        if (path.has(previous)) continue;
        path.add(next);
        path.add(previous);
        const found = extend(previous, path);
        path.delete(next);
        path.delete(previous);
        if (!found) continue;
      }
      partner.set(label, next);
      partner.set(next, label);
      return true;
    }
    return false;
  }
  while (partner.size < limit * 2) {
    let added = false;
    for (const label of neighbors.keys()) {
      if (!partner.has(label) && extend(label, new Set([label]))) {
        added = true;
        break;
      }
    }
    if (!added) break;
  }
  const pairs: Card[] = [];
  for (const [a, b] of partner) {
    if (a < b) pairs.push(neighbors.get(a)!.get(b)!);
  }
  return pairs;
}

export function canPlayMatch(cards: readonly Card[]) {
  return cards.length >= 3 && selectPairs(cards, 3).length === 3;
}

export function createMatchTiles(cards: readonly Card[]): MatchTile[] {
  const pairs = selectPairs(shuffleCards(cards), PAIRS_PER_ROUND);
  if (pairs.length < 3) return [];
  const tiles: MatchTile[] = [];
  for (const card of pairs) {
    for (const kind of ["term", "definition"] as const) {
      tiles.push({ id: card.id + ":" + kind, pairId: card.id, kind, text: card[kind].trim() });
    }
  }
  return shuffleCards(tiles);
}

export function formatMatchTime(ms: number) {
  const tenths = Math.floor(ms / 100);
  const seconds = String(Math.floor(tenths / 10) % 60).padStart(2, "0");
  return `${Math.floor(tenths / 600)}:${seconds}.${tenths % 10}`;
}
