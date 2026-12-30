import type { Problem } from '../ai/types.ts';

const order = { serious: 0, medium: 1, small: 2 };
/** Drops any problem that doesn't point to a real saved step, then sorts the worst first. */
export function keepProven(problems: Problem[], savedSteps: number[]): Problem[] {
  return problems
    .map((p) => ({ ...p, steps: [...new Set(p.steps)].filter((n) => savedSteps.includes(n)) }))
    .filter((p) => p.steps.length > 0)
    .sort((a, b) => order[a.seriousness] - order[b.seriousness]);
}
