import type { CardRecord } from "./store";

// Skip ambiguous text on either side so every visible tile has one answer.
export function matchCards(cards: CardRecord[]) {
  const normalize = (text: string) => text.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  const terms = new Map<string, number>();
  const definitions = new Map<string, number>();
  const entries = cards.map(card => ({ card, term: normalize(card.term), definition: normalize(card.definition) }))
    .filter(entry => entry.term && entry.definition);
  for (const { term, definition } of entries) {
    terms.set(term, (terms.get(term) ?? 0) + 1);
    definitions.set(definition, (definitions.get(definition) ?? 0) + 1);
  }
  return entries.filter(({ term, definition }) => terms.get(term) === 1 && definitions.get(definition) === 1)
    .map(entry => entry.card);
}
