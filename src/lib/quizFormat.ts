export const MIN_PRACTICE_QUESTIONS = 1;
export const PRACTICE_FULL_REWARD_QUESTIONS = 30;
export type PracticeCard = { term: string; definition: string };
export type PracticeMix = { multipleChoice: number; identification: number; trueFalse: number };
export const practiceMixTotal = (mix: PracticeMix) => mix.multipleChoice + mix.identification + mix.trueFalse;
export function practiceCards<T extends PracticeCard>(cards: readonly T[]) {
  return cards.filter(card => card.term.trim() && card.definition.trim());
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
