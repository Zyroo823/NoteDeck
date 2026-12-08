import { z } from "zod";
import { cleanPlainText } from "../src/lib/studyLogic";
import type { CardRecord, StudySetRecord } from "./store";

const text = (limit: number) => z.string().max(limit).transform(cleanPlainText).pipe(z.string().min(1));
const comparable = (value: string) => value.normalize("NFKC").replace(/\s+/g, " ").toLowerCase();

const question = z.strictObject({
  prompt: text(500),
  choices: z.array(text(500)).length(4).refine(
    choices => new Set(choices.map(comparable)).size === choices.length,
    "Each Test question needs four distinct choices.",
  ),
  correctIndex: z.number().int().min(0).max(3),
});

export const generatedTestSchema = z.array(question).min(1).max(10).refine(
  questions => new Set(questions.map(({ prompt }) => comparable(prompt))).size === questions.length,
  "Test questions must be distinct.",
);

export type GeneratedTest = z.infer<typeof generatedTestSchema>;

export const mockTestSchema = z.array(question.extend({
  prompt: text(1200),
  explanation: text(700),
})).min(3).max(8).refine(
  questions => new Set(questions.map(({ prompt }) => comparable(prompt))).size === questions.length,
  "Mock Test questions must be distinct.",
);

export type MockTest = z.infer<typeof mockTestSchema>;

export function mockTestSource(set: StudySetRecord, cards: CardRecord[]): string {
  const notes = set.studySource?.text.trim();
  if (notes && notes.length >= 30) return notes.slice(0, 24_000);
  return cards.filter(card => card.setId === set.id && card.term.trim() && card.definition.trim())
    .map(card => `${card.term}: ${card.definition}`).join("\n").slice(0, 24_000);
}
