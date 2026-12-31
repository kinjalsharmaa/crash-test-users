// What any AI must be able to do. The rest of the app only knows this file,
// so changing the AI later means writing one new file next to gemini.ts.
import { z } from 'zod';
import type { Tester } from '../testers/types.ts';

const grid = z.number().min(0).max(1000); // positions on Gemini's 1000 x 1000 grid
export const actionSchema = z.discriminatedUnion('name', [
  z.object({ name: z.literal('click'), x: grid, y: grid }),
  z.object({ name: z.literal('double_click'), x: grid, y: grid }),
  z.object({ name: z.literal('move'), x: grid, y: grid }),
  z.object({ name: z.literal('type'), text: z.string().max(500), press_enter: z.boolean().default(false) }),
  z.object({ name: z.literal('scroll'), x: grid, y: grid, direction: z.enum(['up', 'down', 'left', 'right']), magnitude_in_pixels: z.number().min(1).max(3000).default(300) }),
  z.object({ name: z.literal('press_key'), key: z.string().min(1).max(20), times: z.number().int().min(1).max(20).default(1) }),
  z.object({ name: z.literal('wait'), seconds: z.number().min(0).max(10).default(1) }),
  z.object({ name: z.literal('go_back') }),
  z.object({ name: z.literal('take_screenshot') }),
]);
export type Action = z.infer<typeof actionSchema>;

export const moods = ['calm', 'unsure', 'stuck'] as const;
export const thoughtSchema = z.object({ thought: z.string().trim().min(1).max(400), mood: z.enum(moods), finished: z.boolean() });

export type Usage = { inputTokens: number; outputTokens: number };
export type Decision = z.infer<typeof thoughtSchema> & {
  action: Action | null;
  needsPerson: string | null; // set when the AI asks for a person's confirmation
  usage: Usage;
};

// What the AI is reminded of. It leaves out hidden labels and whether the page changed:
// a real visitor wouldn't be told those, and they would give the answers away.
export type PastStep = { n: number; thought: string; mood: string; did: string };
export type StepQuestion = { task: string; tester: Tester; screenshot: Buffer; past: PastStep[]; pageUrl: string };

export const problemsSchema = z.object({
  problems: z.array(z.object({
    title: z.string().min(1).max(120), why: z.string().min(1).max(500),
    seriousness: z.enum(['serious', 'medium', 'small']), steps: z.array(z.number().int()),
  })).max(12),
});
export type Problem = z.infer<typeof problemsSchema>['problems'][number];
export type ProblemQuestion = { task: string; tester: Tester; steps: PastStep[]; screenshots: { n: number; png: Buffer }[]; ending: string };

// The report: problems that are really the same are put together, each with one suggested fix.
export const guidelineCodes = ['1.1.1', '1.3.1', '1.3.5', '1.4.1', '1.4.3', '1.4.4', '1.4.10', '1.4.11', '1.4.13', '2.1.1', '2.1.2', '2.2.1', '2.4.1', '2.4.3', '2.4.4', '2.4.6', '2.4.7', '2.4.11', '2.5.3', '2.5.8', '3.1.3', '3.2.2', '3.2.3', '3.2.4', '3.3.1', '3.3.2', '3.3.3', '4.1.2', '4.1.3'] as const;
export const reportSchema = z.object({
  groups: z.array(z.object({
    problems: z.array(z.number().int()).min(1),   // the numbers of the problems that belong together
    title: z.string().min(1).max(80), why: z.string().min(1).max(300), fix: z.string().min(1).max(500),
    before: z.string().max(4000), after: z.string().max(4000), // two small sketches in plain HTML
    guidelines: z.array(z.enum(guidelineCodes)).max(3),
    same_as: z.number().int().optional(),          // the number of the same problem in an earlier test
  })).max(20),
});
export type ReportGroup = z.infer<typeof reportSchema>['groups'][number];
export type ReportQuestion = { task: string; problems: { number: number; tester: string; title: string; why: string; seriousness: Problem['seriousness'] }[]; screenshots: { number: number; png: Buffer }[]; earlier?: { number: number; title: string; why: string }[] };

export interface TesterAI {
  readonly name: string;
  readonly isFake: boolean;
  nextStep(q: StepQuestion): Promise<Decision>;
  findProblems(q: ProblemQuestion): Promise<{ problems: Problem[]; usage: Usage }>;
  writeReport(q: ReportQuestion): Promise<{ groups: ReportGroup[]; usage: Usage }>;
  costUsd(u: Usage): number;
}

/** An AI error we can explain in plain words. usage = tokens already paid for. */
export class AIError extends Error {
  usage: Usage;
  temporary: boolean; // true when trying again soon may work
  usedUp = false;     // true when the day's allowance is gone, so nobody else needs to try today
  tryOther = false;   // true when another model may still answer
  slow = false;       // true when it already kept us waiting, so take a break before the next try
  constructor(message: string, usage: Usage = { inputTokens: 0, outputTokens: 0 }, temporary = false) { super(message); this.usage = usage; this.temporary = temporary; }
}
