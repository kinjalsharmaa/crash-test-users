// Every limit in one place. Change a number here and the whole app follows.
export const limits = {
  maxSteps: 25,              // steps per tester
  maxMs: 3 * 60_000,         // 3 minutes per tester
  maxSpendUsd: 0.5,          // stop a tester who gets too expensive

  sameActionNoChange: 3,     // same action this many times, page never changes: stuck
  anyActionNoChange: 6,      // this many actions in a row, page never changes: stuck
  saysStuck: 3,              // the AI says "stuck" this many times in a row: stuck

  aiTries: 3,                // if the AI is busy or silent, ask this many times
  aiRetryWaitMs: 5_000,      // wait this long before asking again, then twice as long
  aiAnswerMs: 40_000,        // the AI must answer each question within this

  pageLoadMs: 20_000,        // slower than this: "too slow"
  settleMs: 700,             // wait after an action so the page can react
  pageQuietMs: 5_000,        // then wait up to this long for the page to finish loading
  lastSteps: 5,              // how many past steps the AI is reminded of
  maxTypedLetters: 120,
  newScreenShare: 0.4,       // more than this much of the page changed: count it as a new screen
};
// If Gemini's main model (AI_MODEL) is busy or used up, ask these instead, in this order.
// Each must support computer use: https://ai.google.dev/gemini-api/docs/computer-use
export const backupModels = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'];
// Limits for everyone together. The worker copies these to the database when it starts, because
// the database is what checks them: a limit in the browser alone could be skipped.
export const dailyLimits = {
  testsADay: 3,              // real tests per person in 24 hours (the scripted demo doesn't count)
  spendADayUsd: 1,           // AI spending per day for the whole app
  keepPicturesDays: 30,      // screenshots are deleted after this
};
// How the worker behaves. The worker is the separate program that runs the tests.
export const workerLimits = {
  atOnce: 2,                 // testers running at the same time, so the laptop can cope
  lookForWorkMs: 2_000,      // how often it asks for a waiting test
  checkInMs: 1_000,          // how often it asks "did someone press pause or stop?"
  silentMs: 30_000,          // no answer from the database for this long: give up on the run
  cleanUpMs: 60_000,         // how often it looks for screenshots to delete
  saveTries: 4,              // tries to save a step before giving up
  demoThinkMs: 2_200,        // the scripted demo waits this long, so people can follow it
};
export type Limits = typeof limits;
