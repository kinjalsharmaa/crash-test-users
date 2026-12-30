// Every limit in one place. Change a number here and the whole app follows.
export const limits = {
  maxSteps: 25,              // steps per tester
  maxMs: 3 * 60_000,         // 3 minutes per tester
  maxSpendUsd: 0.5,          // stop a tester who gets too expensive

  sameActionNoChange: 3,     // same action this many times, page never changes: stuck
  anyActionNoChange: 6,      // this many actions in a row, page never changes: stuck
  saysStuck: 3,              // the AI says "stuck" this many times in a row: stuck

  aiTries: 3,                // if the AI is busy or silent, ask this many times
  aiRetryWaitMs: 5_000,
  aiAnswerMs: 40_000,        // the AI must answer each question within this

  pageLoadMs: 20_000,        // slower than this: "too slow"
  settleMs: 700,             // wait after an action so the page can react
  lastSteps: 5,              // how many past steps the AI is reminded of
  maxTypedLetters: 120,
};
export type Limits = typeof limits;
