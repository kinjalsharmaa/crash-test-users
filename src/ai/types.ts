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
  z.object({ name: z.literal('press_key'), key: z.string().min(1).max(20) }),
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
export type StepQuestion = { task: string; tester: Tester; screenshot: Buffer; past: PastStep[]; pageUrl: string;
  ownPracticePage?: boolean; // true only for our own booking page, which we know has no tricks
};

export const problemsSchema = z.object({
  problems: z.array(z.object({
    title: z.string().min(1).max(120), why: z.string().min(1).max(500),
    seriousness: z.enum(['serious', 'medium', 'small']), steps: z.array(z.number().int()),
  })).max(12),
});
export type Problem = z.infer<typeof problemsSchema>['problems'][number];
export type ProblemQuestion = { task: string; tester: Tester; steps: PastStep[]; screenshots: { n: number; png: Buffer }[]; ending: string };

export interface TesterAI {
  readonly name: string;
  readonly isFake: boolean;
  nextStep(q: StepQuestion): Promise<Decision>;
  findProblems(q: ProblemQuestion): Promise<{ problems: Problem[]; usage: Usage }>;
  costUsd(u: Usage): number;
}

/** An AI error we can explain in plain words. usage = tokens already paid for. */
export class AIError extends Error {
  usage: Usage;
  temporary: boolean; // true when trying again soon may work
  constructor(message: string, usage: Usage = { inputTokens: 0, outputTokens: 0 }, temporary = false) { super(message); this.usage = usage; this.temporary = temporary; }
}
