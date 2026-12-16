import { randomInt, randomUUID } from "node:crypto";
import { z } from "zod";
import type { AssessmentAnswer, AssessmentQuestion, AttemptView } from "../src/types/assessment";
import type { CardRecord, QuizAttemptRecord, StudySetRecord } from "./store";
import type { openStudyData } from "./study-data";
import { hasCurrentQuizBank, mockBank, type GeneratedTest, type MockTest } from "./generated-test";
import { pointsEarnedForAttempt, rewardAssessment, type PointTransactionRecord } from "./wallet";
import { PRACTICE_FULL_REWARD_QUESTIONS, MOCK_QUESTIONS, MOCK_TEST_TYPES, type MockTestType } from "../src/lib/quizFormat";

type StudyData = ReturnType<typeof openStudyData>["data"];
const pendingAttemptFields = { test: "pendingAssessment", mock: "pendingMockAttempt", match: "pendingMatchAttempt" } as const;
const submission = z.strictObject({ answers: z.array(z.strictObject({
  questionId: z.uuid(), choiceId: z.uuid(),
})).min(1) });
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
  questions: (AssessmentQuestion & { sourceId: string; correctChoiceId: string; explanation?: string })[];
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
});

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
  if (pending?.source === source && !expired(pending)) {
    if (mock && input.data.mockTestType && type !== activeMockTestType(pending)) {
      throw new AssessmentError(409, "Finish your current Mock Test before starting a different question type.");
    }
    return { view: attemptView(set.id, pending), created: false };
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
  return questions.map(({ id, prompt, choices }) => ({ id, prompt, choices }));
}

function attemptView(setId: string, issued: IssuedAttempt): AttemptView {
  return { id: issued.id, setId, source: issued.source, startedAt: issued.startedAt, result: null,
    questions: publicAssessmentQuestions(issued.questions) };
}

function gradedAnswers(evidence: AssessmentEvidence) {
  const { issued, answers } = evidence;
  return answers.map((answer, i) => {
    const question = issued.questions[i];
    const graded = { ...answer, isCorrect: answer.choiceId === question.correctChoiceId };
    if (!question.explanation && issued.source !== "match") return graded;
    return { ...graded, feedback: {
      correctChoice: question.choices.find(choice => choice.id === question.correctChoiceId)!.label,
      explanation: question.explanation ?? "",
    } };
  });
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
  const byQuestion = new Map(parsed.data.answers.map(a => [a.questionId, a.choiceId]));
  // Canonical question order makes an equivalent retry independent of array order.
  return questions.map(q => {
    const choiceId = byQuestion.get(q.id);
    if (!choiceId || !q.choices.some(c => c.id === choiceId)) throw new AssessmentError(400, "A question or choice does not belong to this attempt.");
    return { questionId: q.id, choiceId };
  });
}

export function submitAssessment(data: StudyData, id: string, body: unknown) {
  const attempt = findAttempt(data, id);
  const { issued } = attempt;
  if (!attempt.row && issued.source === "match") throw new AssessmentError(410, "Start a new round from the Match board.");
  const answers = checkedAssessmentAnswers(issued.questions, body);
  if (issued.source === "match" && new Set(answers.map(answer => answer.choiceId)).size !== answers.length) {
    throw new AssessmentError(400, "Use each definition once.");
  }
  if (attempt.row) {
    if (answers.some((a, i) => a.choiceId !== attempt.evidence.answers[i].choiceId)) {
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
