export const MIN_PRACTICE_QUESTIONS = 1;
export const MAX_PRACTICE_QUESTIONS = 30;
export function practiceCards<T extends { term: string; definition: string }>(cards: readonly T[]) {
  const seen = new Set<string>();
  return cards.filter(card => {
    const term = card.term.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
    if (!term || !card.definition.trim() || seen.has(term)) return false;
    seen.add(term);
    return true;
  });
}
export const MOCK_QUESTIONS = 50;
export const MOCK_TEST_TYPES = ["mixed", "identification", "situational"] as const;
export type MockTestType = (typeof MOCK_TEST_TYPES)[number];
export const MIN_IDENTIFICATION_TERMS = 10;
export const MOCK_TEST_TYPE_LABELS: Record<MockTestType, string> = {
  mixed: "Mixed",
  identification: "All Identification",
  situational: "All Situational",
};
