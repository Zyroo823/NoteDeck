import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import type { AssessmentAnswer, AssessmentQuestion, AttemptView } from "../src/types/assessment";
import type { CardRecord, QuizAttemptRecord, StudySetRecord } from "./store";
import type { openStudyData } from "./study-data";
import { comparable, hasCurrentQuizBank, mockBank, type GeneratedTest, type MockTest } from "./generated-test";
import { pointsEarnedForAttempt, rewardAssessment, type PointTransactionRecord } from "./wallet";
import { PRACTICE_FULL_REWARD_QUESTIONS, MOCK_QUESTIONS, MOCK_TEST_TYPES, practiceCards, practiceMixTotal, type PracticeMix, type MockTestType } from "../src/lib/quizFormat";

type StudyData = ReturnType<typeof openStudyData>["data"];
const pendingAttemptFields = { test: "pendingAssessment", mock: "pendingMockAttempt", match: "pendingMatchAttempt" } as const;
const submission = z.strictObject({ answers: z.array(z.union([
  z.strictObject({ questionId: z.uuid(), choiceId: z.uuid() }),
  z.strictObject({ questionId: z.uuid(), text: z.string().trim().min(1).max(500) }),
])).min(1) });
const OPEN_ATTEMPT_LIFETIME_MS = 24 * 60 * 60 * 1000;

export interface AssessmentEvidence {
  issued: IssuedAttempt;
  answers: AssessmentAnswer[];
}

export interface IssuedAttempt {
  id: string;
  version: 1;
  source: AttemptView["source"];
  startedAt: string;
  bankSize?: number;
  mockTestType?: MockTestType;
  lockedAnswers?: AssessmentAnswer[];
  questions: (AssessmentQuestion & { sourceId: string; correctChoiceId: string; acceptedTexts?: string[]; explanation?: string })[];
}

export class AssessmentError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function issueGeneratedTest(test: GeneratedTest | MockTest): IssuedAttempt["questions"] {
  return test.map((question, index) => {
    const { prompt, choices, correctIndex } = question;
    const identified = choices.map(label => ({ id: randomUUID(), label }));
    return {
      id: randomUUID(), sourceId: String(index), prompt,
      correctChoiceId: identified[correctIndex].id, choices: shuffled(identified),
      explanation: "explanation" in question ? question.explanation : undefined,
    };
  });
}

const startInput = z.strictObject({
  setId: z.string().min(1).max(256),
  mode: z.enum(["test", "mock", "match"]).default("test"),
  questionCount: z.number().int().min(1).optional(),
  format: z.literal("expanded").optional(),
  mockTestType: z.enum(MOCK_TEST_TYPES).optional(),
  practiceMix: z.strictObject({ multipleChoice: z.number().int().nonnegative(), identification: z.number().int().nonnegative(), trueFalse: z.number().int().nonnegative() }).optional(),
});

function customPractice(cards: CardRecord[], mix: PracticeMix): IssuedAttempt["questions"] {
  const complete = practiceCards(cards);
  const total = practiceMixTotal(mix);
  if (!total || total > complete.length) throw new AssessmentError(400, `Choose between 1 and ${complete.length} questions.`);
  const selected = shuffled(complete).slice(0, total);
  const questions: IssuedAttempt["questions"] = [];
  const types = [...Array(mix.multipleChoice).fill("multiple-choice"), ...Array(mix.identification).fill("identification"), ...Array(mix.trueFalse).fill("true-false")] as NonNullable<AssessmentQuestion["kind"]>[];
  for (const [index, kind] of types.entries()) {
    const card = selected[index];
    const base = { id: randomUUID(), sourceId: card.id, kind, correctChoiceId: randomUUID(), explanation: card.definition };
    if (kind === "identification") {
      const acceptedTexts = [...new Set(complete.filter(candidate => comparable(candidate.definition) === comparable(card.definition)).map(candidate => candidate.term))];
      questions.push({ ...base, prompt: `Identify the term: ${card.definition}`, choices: [], acceptedTexts });
      continue;
    }
    const knownDefinitions = new Set(complete.filter(candidate => comparable(candidate.term) === comparable(card.term)).map(candidate => comparable(candidate.definition)));
    const alternatives = [...new Map(shuffled(complete).filter(candidate => !knownDefinitions.has(comparable(candidate.definition)))
      .map(candidate => [comparable(candidate.definition), candidate.definition])).values()];
    if (kind === "true-false") {
      const isTrue = !alternatives.length || (index - mix.multipleChoice - mix.identification) % 2 === 0;
      const choices = [{ id: randomUUID(), label: "True" }, { id: randomUUID(), label: "False" }];
      questions.push({ ...base, prompt: `${card.term} — ${isTrue ? card.definition : alternatives[0]}`, choices, correctChoiceId: choices[isTrue ? 0 : 1].id });
      continue;
    }
    if (!alternatives.length) throw new AssessmentError(422, "Multiple choice requires at least two different flashcard definitions. Choose identification or true/false for this set.");
    const correct = { id: randomUUID(), label: card.definition };
    questions.push({ ...base, prompt: `What is ${card.term}?`, choices: shuffled([correct, ...alternatives.slice(0, 3).map(label => ({ id: randomUUID(), label }))]), correctChoiceId: correct.id });
  }
  return shuffled(questions);
}

export function activeMockTestType(pending: IssuedAttempt | undefined) {
  return pending?.source === "mock-test" && !expired(pending) ? pending.mockTestType ?? "mixed" : undefined;
}

export function startAssessment(data: StudyData, body: unknown) {
  const input = startInput.safeParse(body);
  if (!input.success) throw new AssessmentError(400, "Choose a study set and a valid question count.");
  const set = data.studySets.find(s => s.id === input.data.setId);
  if (!set) throw new AssessmentError(404, "Study set not found.");
  if (input.data.mode === "match") throw new AssessmentError(410, "Start Match from the game board.");
  const mock = input.data.mode === "mock";
  const field = pendingAttemptFields[input.data.mode];
  const pending = set[field];
  const type = input.data.mockTestType ?? "mixed";
  const generated = mock ? mockBank(set, type)?.questions : set.generatedTest;
  const source = mock ? "mock-test" : "generated-test";
  if (input.data.practiceMix && mock) throw new AssessmentError(400, "Question mixes are available for Practice Tests.");
  if (pending?.source === source && !expired(pending)) {
    if (mock && input.data.mockTestType && type !== activeMockTestType(pending)) {
      throw new AssessmentError(409, "Finish your current Mock Test before starting a different question type.");
    }
    return { view: attemptView(set.id, pending), created: false };
  }
  if (input.data.practiceMix) {
    const cards = data.cards.filter(card => card.setId === set.id);
    const issued: IssuedAttempt = { id: randomUUID(), version: 1, startedAt: new Date().toISOString(), source,
      questions: customPractice(cards, input.data.practiceMix), bankSize: Math.max(PRACTICE_FULL_REWARD_QUESTIONS, practiceCards(cards).length) };
    set[field] = issued;
    return { view: attemptView(set.id, issued), created: true };
  }
  const expanded = mock ? generated?.length === MOCK_QUESTIONS : hasCurrentQuizBank(set, "test");
  if (!generated?.length || (input.data.format === "expanded" && !hasCurrentQuizBank(set, mock ? "mock" : "test", type))) throw new AssessmentError(409, mock
    ? "Prepare the 50-question Mock Test for this set first."
    : "This set has no generated Test in the new format. Prepare its Practice Test first.");
  const requested = input.data.questionCount;
  if (!mock && requested !== undefined && (expanded ? requested > generated.length : requested > 10)) {
    throw new AssessmentError(400, expanded ? `Choose up to ${generated.length} Practice Test questions.` : "Prepare the updated Practice Test first.");
  }
  const count = mock && expanded ? MOCK_QUESTIONS : requested ?? generated.length;
  // Keep the existing order for full quizzes. Short quizzes use a sample of the saved bank.
  const issuedQuestions = issueGeneratedTest(generated);
  const shortened = count < issuedQuestions.length;
  const issued: IssuedAttempt = {
    id: randomUUID(), version: 1, startedAt: new Date().toISOString(),
    source, ...(mock ? { mockTestType: type } : {}),
    questions: shortened ? shuffled(issuedQuestions).slice(0, count) : issuedQuestions,
    ...(!mock && expanded ? { bankSize: Math.max(PRACTICE_FULL_REWARD_QUESTIONS, issuedQuestions.length) } : shortened ? { bankSize: issuedQuestions.length } : {}),
  };
  set[field] = issued;
  return { view: attemptView(set.id, issued), created: true };
}

export function describeAssessment(row: QuizAttemptRecord) {
  if (row.attemptType === "match") return { label: "Match", mode: "match" } as const;
  if (row.attemptType === "mock_test") return { label: "Mock Test", mode: "mock" } as const;
  if (row.evidence?.issued.source === "generated-test") return { label: "Test", mode: "test" } as const;
  return { label: row.attemptType === "practice_test" ? "Practice Test" : "Flashcard test", mode: undefined };
}

function expired(issued: IssuedAttempt) {
  return Date.now() >= Date.parse(issued.startedAt) + OPEN_ATTEMPT_LIFETIME_MS;
}

export function publicAssessmentQuestions(questions: IssuedAttempt["questions"]): AssessmentQuestion[] {
  return questions.map(({ id, prompt, choices, kind }) => ({ id, prompt, choices, ...(kind ? { kind } : {}) }));
}

function attemptView(setId: string, issued: IssuedAttempt): AttemptView {
  return { id: issued.id, setId, source: issued.source, startedAt: issued.startedAt, result: null,
    ...(issued.lockedAnswers?.length ? { lockedAnswers: issued.lockedAnswers.map(answer => gradeAnswer(issued.questions.find(q => q.id === answer.questionId)!, answer, true)) } : {}),
    questions: publicAssessmentQuestions(issued.questions) };
}

function gradeAnswer(question: IssuedAttempt["questions"][number], answer: AssessmentAnswer, reveal = false) {
  const graded = { ...answer, isCorrect: question.kind === "identification" ? Boolean(answer.text && question.acceptedTexts?.some(term => comparable(term) === comparable(answer.text!))) : answer.choiceId === question.correctChoiceId };
  if (!question.explanation && !reveal) return graded;
  return { ...graded, feedback: {
    correctChoice: question.kind === "identification" ? question.acceptedTexts!.join(" / ") : question.choices.find(choice => choice.id === question.correctChoiceId)!.label,
    explanation: question.explanation ?? "",
  } };
}

function gradedAnswers(evidence: AssessmentEvidence) {
  return evidence.answers.map((answer, i) => gradeAnswer(evidence.issued.questions[i], answer, evidence.issued.source === "match"));
}

function completedView(row: QuizAttemptRecord, evidence: AssessmentEvidence, pointsEarned: number): AttemptView {
  return { ...attemptView(row.setId, evidence.issued), result: {
    score: row.score, total: row.total, completedAt: row.createdAt,
    pointsEarned,
    answers: gradedAnswers(evidence),
  } };
}

export function exportAssessments(sets: StudySetRecord[], history: QuizAttemptRecord[], transactions: PointTransactionRecord[]) {
  return [
    ...sets.flatMap(set => Object.values(pendingAttemptFields).flatMap(field => {
      const issued = set[field];
      return issued ? [attemptView(set.id, issued)] : [];
    })),
    ...history.flatMap(a => a.evidence ? [completedView(a, a.evidence, pointsEarnedForAttempt(transactions, a.id))] : []),
  ];
}

// Both lookups receive only the authenticated owner's scope.
function findAttempt(data: StudyData, id: string) {
  const row = data.quizAttempts.find(a => a.id === id);
  if (row?.evidence) return { issued: row.evidence.issued, row, evidence: row.evidence } as const;
  for (const set of data.studySets) {
    const issued = Object.values(pendingAttemptFields).map(field => set[field]).find(attempt => attempt?.id === id);
    if (issued) {
      if (expired(issued)) throw new AssessmentError(410, "This attempt expired. Start a new attempt.");
      return { issued, set } as const;
    }
  }
  throw new AssessmentError(404, "Attempt not found.");
}

export function loadAssessment(data: StudyData, id: string): AttemptView {
  const attempt = findAttempt(data, id);
  return attempt.row
    ? completedView(attempt.row, attempt.evidence, pointsEarnedForAttempt(data.pointTransactions, id))
    : attemptView(attempt.set.id, attempt.issued);
}

export function checkedAssessmentAnswers(questions: IssuedAttempt["questions"], body: unknown) {
  const parsed = submission.safeParse(body);
  if (!parsed.success || parsed.data.answers.length !== questions.length) {
    throw new AssessmentError(400, "Submit exactly one choice for each question.");
  }
  const byQuestion = new Map(parsed.data.answers.map(a => [a.questionId, a]));
  // Canonical question order makes an equivalent retry independent of array order.
  return questions.map(q => {
    const answer = byQuestion.get(q.id);
    if (q.kind === "identification" && answer && "text" in answer) return { questionId: q.id, text: answer.text };
    if (!answer || !("choiceId" in answer) || !q.choices.some(c => c.id === answer.choiceId)) throw new AssessmentError(400, "A question or choice does not belong to this attempt.");
    return { questionId: q.id, choiceId: answer.choiceId };
  });
}

export function lockMockAnswer(data: StudyData, id: string, body: unknown) {
  const attempt = findAttempt(data, id);
  const { issued } = attempt;
  if (issued.source !== "mock-test" || attempt.row) throw new AssessmentError(409, "This Mock Test is no longer open for feedback.");
  const parsed = submission.safeParse(body);
  const question = parsed.success && parsed.data.answers.length === 1 && issued.questions.find(q => q.id === parsed.data.answers[0].questionId);
  if (!question) throw new AssessmentError(400, "Choose one answer for this Mock Test question.");
  const [answer] = checkedAssessmentAnswers([question], body);
  const locked = issued.lockedAnswers ??= [];
  if (locked.some(a => a.questionId === answer.questionId)) return { view: attemptView(attempt.set.id, issued), created: false };
  locked.push(answer);
  return { view: attemptView(attempt.set.id, issued), created: true };
}

export function submitAssessment(data: StudyData, id: string, body: unknown) {
  const attempt = findAttempt(data, id);
  const { issued } = attempt;
  if (!attempt.row && issued.source === "match") throw new AssessmentError(410, "Start a new round from the Match board.");
  const answers = checkedAssessmentAnswers(issued.questions, body);
  if (issued.lockedAnswers?.some(locked => {
    const answer = answers.find(a => a.questionId === locked.questionId);
    return answer?.choiceId !== locked.choiceId || answer?.text !== locked.text;
  })) throw new AssessmentError(409, "A submitted question is locked. Reload the Mock Test to continue.");
  if (issued.source === "match" && new Set(answers.map(answer => answer.choiceId)).size !== answers.length) {
    throw new AssessmentError(400, "Use each definition once.");
  }
  if (attempt.row) {
    if (answers.some((a, i) => a.choiceId !== attempt.evidence.answers[i].choiceId || a.text !== attempt.evidence.answers[i].text)) {
      throw new AssessmentError(409, "This attempt was already submitted with different answers.");
    }
    return { view: completedView(attempt.row, attempt.evidence, pointsEarnedForAttempt(data.pointTransactions, id)), created: false };
  }
  const { set } = attempt;
  const evidence = { issued, answers };
  const row: QuizAttemptRecord = {
    id, userId: set.userId, setId: set.id, attemptType: issued.source === "match" ? "match" : issued.source === "mock-test" ? "mock_test" : "set_test", evidence,
    score: gradedAnswers(evidence).filter(a => a.isCorrect).length,
    total: issued.questions.length, createdAt: new Date().toISOString(),
  };
  delete set[pendingAttemptFields[issued.source === "match" ? "match" : issued.source === "mock-test" ? "mock" : "test"]];
  set.updatedAt = row.createdAt;
  data.quizAttempts.push(row);
  const pointsEarned = rewardAssessment(data.pointTransactions, row);
  return { view: completedView(row, evidence, pointsEarned), created: true };
}
