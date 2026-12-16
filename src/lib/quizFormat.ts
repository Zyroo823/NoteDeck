export const MIN_PRACTICE_QUESTIONS = 20;
export const MAX_PRACTICE_QUESTIONS = 30;
export const MOCK_QUESTIONS = 50;
export const MOCK_TEST_TYPES = ["mixed", "identification", "situational"] as const;
export type MockTestType = (typeof MOCK_TEST_TYPES)[number];
export const MIN_IDENTIFICATION_TERMS = 10;
export const MOCK_TEST_TYPE_LABELS: Record<MockTestType, string> = {
  mixed: "Mixed",
  identification: "All Identification",
  situational: "All Situational",
};
