export interface IssuedSprintGate {
  prompt: string;
  choices: [string, string, string];
  choiceIds: [string, string, string];
  readSeconds: number;
}

export interface IssuedSprintRound {
  roundId: string;
  seed: number;
  gates: IssuedSprintGate[];
}

export interface SprintSubmission {
  gateIndex: number;
  choiceId: string;
  clientTimeMs: number;
}

export interface SprintReceipt {
  roundId: string;
  points: number;
  correct: number;
  reached: number;
  distinctCorrect: number;
  previousPoints: number;
  remainingBeforeAward: number;
  reason: "graded" | "too_fast" | "expired" | "invalid_answers";
}
