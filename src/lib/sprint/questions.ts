import { courseSpacing, nextRandom } from "./course";
import type { SprintSet } from "./eligibility";
import type { Lane } from "./physics";
import type { IssuedSprintRound } from "../../types/sprint";

export interface SprintQuestion {
  readonly prompt: string;
  readonly choices: readonly [string, string, string];
  readonly gateLabels: readonly string[];
  readonly correctLane: Lane;
  readonly readSeconds: number;
}

function gateSigns(choices: readonly string[]) {
  return Object.freeze(choices.map(choice => {
    const symbols = Array.from(choice);
    return symbols.length > 16 ? symbols.slice(0, 15).join("") + "…" : choice;
  }));
}

export function issuedQuestions(round: IssuedSprintRound, deck: SprintSet) {
  const known = new Map(deck.prompts.map(prompt => [prompt.text, prompt.answers]));
  const questions = round.gates.map(gate => {
    // Immediate study feedback uses the learner's existing flashcards. The wallet grades independently.
    const answers = known.get(gate.prompt);
    const slot = gate.choices.findIndex(label => answers?.includes(label));
    if (slot < 0) throw new Error("This set changed. Reload it before starting.");
    return { prompt: gate.prompt, choices: gate.choices, correctLane: (slot - 1) as Lane,
      gateLabels: gateSigns(gate.choices), readSeconds: gate.readSeconds };
  });
  const overtimeQuestions = createSprintQuestions(deck, round.seed);
  return (index: number) => questions[index] ?? overtimeQuestions(index);
}

export function createSprintQuestions(deck: SprintSet, seed: number) {
  if (deck.eligibility.problem) throw new Error("This set cannot make Sprint questions.");
  const size = deck.prompts.length;
  let cachedCycle = -1;
  let order: SprintSet["prompts"] = [];
  let questions: (SprintQuestion | undefined)[] = [];

  function cycleOrder(cycle: number) {
    let state = (seed ^ Math.imul(cycle, 0x9e3779b1)) >>> 0;
    const shuffled = [...deck.prompts];
    for (let i = size - 1; i > 0; i--) {
      state = nextRandom(state);
      const j = Math.floor(state / 0x100000000 * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    return shuffled;
  }

  return (index: number): SprintQuestion => {
    const cycle = Math.floor(index / size);
    if (cycle !== cachedCycle) {
      // Two prompts must keep their initial order to alternate across cycle boundaries.
      const shuffled = cycleOrder(size === 2 ? 0 : cycle);
      if (size > 2 && cycle > 0 && shuffled[0] === cycleOrder(cycle - 1)[size - 1]) {
        [shuffled[0], shuffled[1]] = [shuffled[1], shuffled[0]];
      }
      order = shuffled;
      questions = [];
      cachedCycle = cycle;
    }
    const position = index % size;
    const cached = questions[position];
    if (cached) return cached;
    let state = (seed ^ Math.imul(index + 1, 0x85ebca6b)) >>> 0;
    function draw(max: number) {
      state = nextRandom(state);
      return Math.floor(state / 0x100000000 * max);
    }
    const { text, answers } = order[position];
    const wrong = deck.labels.filter(label => !answers.includes(label));
    const correct = answers[draw(answers.length)];
    const distractor = wrong.splice(draw(wrong.length), 1)[0];
    const choices: [string, string, string] = [correct, distractor, wrong[draw(wrong.length)]];
    const slot = draw(3);
    [choices[0], choices[slot]] = [choices[slot], choices[0]];
    const characters = choices.reduce((total, choice) => total + choice.length, text.length);
    const question = Object.freeze({ prompt: text, choices: Object.freeze(choices), gateLabels: gateSigns(choices),
      correctLane: (slot - 1) as Lane, readSeconds: Math.max(courseSpacing.readSeconds, 2 + characters / 18) });
    questions[position] = question;
    return question;
  };
}
