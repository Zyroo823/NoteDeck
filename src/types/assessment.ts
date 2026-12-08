export interface AssessmentQuestion {
  id: string;
  prompt: string;
  choices: { id: string; label: string }[];
}

export interface AssessmentAnswer {
  questionId: string;
  choiceId: string;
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
  result: VerifiedResult | null;
}
