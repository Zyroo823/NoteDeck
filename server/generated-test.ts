import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import type { CardRecord, StudySetRecord } from "./store";
import { MAX_PRACTICE_QUESTIONS, MIN_PRACTICE_QUESTIONS, MOCK_QUESTIONS, type MockTestType } from "../src/lib/quizFormat";

const text = (limit: number) => z.string().max(limit).transform(cleanPlainText).pipe(z.string().min(1));
export const comparable = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();

export const quizQuestionSchema = z.strictObject({
  prompt: text(1200),
  choices: z.array(text(500)).length(4).refine(
    choices => new Set(choices.map(comparable)).size === choices.length,
    "Each Test question needs four distinct choices.",
  ),
  correctIndex: z.number().int().min(0).max(3),
});

export const generatedTestSchema = z.array(quizQuestionSchema).min(MIN_PRACTICE_QUESTIONS).max(MAX_PRACTICE_QUESTIONS).refine(
  questions => new Set(questions.map(({ prompt }) => comparable(prompt))).size === questions.length,
  "Test questions must be distinct.",
);

export type GeneratedTest = z.infer<typeof generatedTestSchema>;

export const mockQuestionSchema = quizQuestionSchema.extend({
  explanation: text(700),
});

export const mockTestSchema = z.array(mockQuestionSchema).length(MOCK_QUESTIONS).refine(
  questions => new Set(questions.map(({ prompt }) => comparable(prompt))).size === questions.length,
  "Mock Test questions must be distinct.",
);

export type MockTest = z.infer<typeof mockTestSchema>;

export const QUIZ_DIFFICULTY_VERSION = 1;
export const PRACTICE_QUIZ_VERSION = 2;

export function mockBank(set: StudySetRecord, type: MockTestType) {
  return type === "mixed" ? { questions: set.mockTest, version: set.mockQuizVersion } : set.mockTestVariants?.[type];
}

export function hasCurrentQuizBank(set: StudySetRecord, mode: "test" | "mock", type: MockTestType = "mixed") {
  if (mode === "mock") {
    const bank = mockBank(set, type);
    return bank?.questions?.length === MOCK_QUESTIONS && bank.version === QUIZ_DIFFICULTY_VERSION;
  }
  const practiceCount = set.generatedTest?.length ?? 0;
  return practiceCount >= MIN_PRACTICE_QUESTIONS && practiceCount <= MAX_PRACTICE_QUESTIONS &&
    set.practiceQuizVersion === PRACTICE_QUIZ_VERSION;
}

function completeCards(set: StudySetRecord, cards: CardRecord[]) {
  return cards.filter(card => card.setId === set.id && card.term.trim() && card.definition.trim());
}

export function identificationTermCount(set: StudySetRecord, cards: CardRecord[]) {
  return new Set(completeCards(set, cards).map(card => comparable(card.term))).size;
}

export function assessmentSource(set: StudySetRecord, cards: CardRecord[]): string {
  const notes = set.studySource?.text.trim();
  const terms = completeCards(set, cards)
    .map(card => `${card.term}: ${card.definition}`).join("\n");
  return [notes, terms].filter(Boolean).join("\n\n");
}
