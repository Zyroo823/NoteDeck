import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import type { CardRecord, StudySetRecord } from "./store";
import { MAX_PRACTICE_QUESTIONS, MIN_PRACTICE_QUESTIONS, MOCK_QUESTIONS } from "../src/lib/quizFormat";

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

export function hasCurrentQuizBank(set: StudySetRecord, mode: "test" | "mock") {
  const practiceCount = set.generatedTest?.length ?? 0;
  return mode === "mock" ? set.mockTest?.length === MOCK_QUESTIONS && set.mockQuizVersion === QUIZ_DIFFICULTY_VERSION :
    practiceCount >= MIN_PRACTICE_QUESTIONS && practiceCount <= MAX_PRACTICE_QUESTIONS &&
      set.practiceQuizVersion === QUIZ_DIFFICULTY_VERSION;
}

export function assessmentSource(set: StudySetRecord, cards: CardRecord[]): string {
  const notes = set.studySource?.text.trim();
  const terms = cards.filter(card => card.setId === set.id && card.term.trim() && card.definition.trim())
    .map(card => `${card.term}: ${card.definition}`).join("\n");
  return [notes, terms].filter(Boolean).join("\n\n");
}
