export const PAIRS_PER_ROUND = 6;
export const BASE_POINTS = 10;
export const COMBO_STEP_POINTS = 5;
export const COMBO_CAP = 5;

export const startingScore = { points: 0, combo: 0, bestCombo: 0, matches: 0, mistakes: 0 };

export function scoreMove(score: typeof startingScore, correct: boolean) {
  if (!correct) return { ...score, combo: 0, mistakes: score.mistakes + 1 };
  const combo = score.combo + 1;
  const award = BASE_POINTS + COMBO_STEP_POINTS * (Math.min(combo, COMBO_CAP) - 1);
  return { ...score, points: score.points + award, combo, bestCombo: Math.max(combo, score.bestCombo), matches: score.matches + 1 };
}

export function scoreRound(tiles: readonly { id: string; pairId: string }[], moves: readonly { a: string; b: string }[]) {
  const pairs = new Map(tiles.map(tile => [tile.id, tile.pairId]));
  const cleared = new Set<string>();
  let score = startingScore;
  for (const { a, b } of moves) {
    const left = pairs.get(a), right = pairs.get(b);
    if (a === b || left === undefined || right === undefined || cleared.has(left) || cleared.has(right)) {
      throw new Error("Invalid tile selection.");
    }
    score = scoreMove(score, left === right);
    if (left === right) cleared.add(left);
  }
  const { points, bestCombo, matches, mistakes } = score;
  return { points, bestCombo, matches, mistakes };
}
