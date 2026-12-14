export const assessmentPointRewards = {
  test: { completion: 10, accuracy: 30, perfect: 5 },
  mock: { completion: 20, accuracy: 70, perfect: 10 },
} as const;

export const legacyMockPointRewards = { completion: 20, accuracy: 50, perfect: 10 } as const;

export const POINTS_PER_MATCH_PAIR = 3;

export const DAILY_STUDY_POINT_LIMIT = 200;
