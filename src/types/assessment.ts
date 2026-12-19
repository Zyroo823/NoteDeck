export interface AssessmentQuestion {
  id: string;
  prompt: string;
  choices: { id: string; label: string }[];
  kind?: "multiple-choice" | "identification" | "true-false";
}

export interface AssessmentAnswer {
  questionId: string;
  choiceId?: string;
  text?: string;
}

export interface VerifiedResult {
  score: number;
  total: number;
  completedAt: string;
  pointsEarned: number;
  answers: (AssessmentAnswer & {
    isCorrect: boolean;
    feedback?: { correctChoice: string; explanation: string };
  })[];
}

export type AssessmentMode = "test" | "mock" | "match";

export interface AttemptView {
  id: string;
  setId: string;
  source: "flashcard-definitions" | "generated-test" | "mock-test" | "match";
  startedAt: string;
  questions: AssessmentQuestion[];
  lockedAnswers?: VerifiedResult["answers"];
  result: VerifiedResult | null;
}
