export const minimumSprintPairs = 3;

type SprintCard = Readonly<{ term: string; definition: string }>;
type Side = keyof SprintCard;
type EligibilityProblem = "too-few-pairs" | "long-text" | "too-few-choices" | "single-prompt";

export interface SprintEligibility {
  readonly playablePairs: number;
  readonly problem: EligibilityProblem | null;
}

const clean = (value: string) => value.trim().replace(/\s+/g, " ");
const key = (value: string) => value.toLowerCase();

function distinctPairs(cards: readonly SprintCard[]): SprintCard[] {
  const pairs = new Map<string, SprintCard>();
  for (const card of cards) {
    const term = clean(card.term), definition = clean(card.definition);
    if (!term || !definition) continue;
    const id = JSON.stringify([key(term), key(definition)]);
    if (!pairs.has(id)) pairs.set(id, Object.freeze({ term, definition }));
  }
  return [...pairs.values()];
}

export function countSprintPairs(cards: readonly SprintCard[]) {
  return distinctPairs(cards).length;
}

interface SprintPrompt {
  readonly text: string;
  readonly answers: readonly string[];
}

export interface SprintSet {
  readonly eligibility: SprintEligibility;
  readonly answerSide: Side;
  readonly prompts: readonly SprintPrompt[];
  readonly labels: readonly string[];
}

export function prepareSprintSet(cards: readonly SprintCard[]): SprintSet {
  const pairs = distinctPairs(cards);
  let termLength = 0, definitionLength = 0;
  for (const pair of pairs) {
    termLength += pair.term.length;
    definitionLength += pair.definition.length;
  }
  const answerSide: Side = termLength <= definitionLength ? "term" : "definition";
  const promptSide: Side = answerSide === "term" ? "definition" : "term";
  const texts = new Map<string, { text: string; answers: Set<string> }>();
  const labels = new Map<string, string>();
  for (const pair of pairs) {
    const text = pair[promptSide], answer = pair[answerSide];
    const promptKey = key(text), answerKey = key(answer);
    if (!labels.has(answerKey)) labels.set(answerKey, answer);
    if (!texts.has(promptKey)) texts.set(promptKey, { text, answers: new Set() });
    texts.get(promptKey)!.answers.add(answerKey);
  }
  const prompts: SprintPrompt[] = [];
  let playablePairs = 0;
  for (const { text, answers } of texts.values()) {
    if (labels.size - answers.size < 2) continue;
    playablePairs += answers.size;
    prompts.push(Object.freeze({ text, answers: Object.freeze([...answers].map(answer => labels.get(answer)!)) }));
  }
  const problem = pairs.length < minimumSprintPairs ? "too-few-pairs"
    : Math.min(termLength, definitionLength) > 120 * pairs.length ? "long-text"
    : playablePairs < minimumSprintPairs ? "too-few-choices"
    : prompts.length === 1 ? "single-prompt" : null;
  return Object.freeze({
    eligibility: Object.freeze({ playablePairs, problem }),
    answerSide, prompts: Object.freeze(prompts), labels: Object.freeze([...labels.values()]),
  });
}

export function sprintEligibilityMessage(problem: EligibilityProblem | null) {
  if (problem === "too-few-pairs") return "Add at least three distinct cards with both a term and a definition.";
  if (problem === "long-text") return "Both sides average over 120 characters. Open Flashcards to study the full text at your own pace.";
  if (problem === "too-few-choices") return "Fewer than three pairs can make a question with two distinct wrong choices.";
  if (problem === "single-prompt") return "Only one question has two distinct wrong choices. Add another question to alternate between gates.";
  return null;
}
