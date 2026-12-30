// Clear rules for "stuck", so it never depends only on the AI's opinion.
import type { Limits } from '../config/limits.ts';
import type { Action, Decision } from '../ai/types.ts';

export type StuckStep = { action: Action | null; mood: Decision['mood']; pageChanged: boolean };

const near = 20; // clicks this close together on the 1000 x 1000 grid count as the same spot
export function sameAction(a: Action | null, b: Action | null): boolean {
  if (!a || !b || a.name !== b.name) return false;
  if ('x' in a && 'x' in b && Math.hypot(a.x - b.x, a.y - b.y) > near) return false;
  if (a.name === 'type' && b.name === 'type') return a.text === b.text;
  if (a.name === 'press_key' && b.name === 'press_key') return a.key === b.key;
  if (a.name === 'scroll' && b.name === 'scroll') return a.direction === b.direction;
  return true;
}

export function whyStuck(steps: StuckStep[], limits: Limits): string | null {
  const last = steps.at(-1);
  if (!last) return null;
  const lastOnes = (n: number) => (steps.length >= n ? steps.slice(-n) : null);

  if (lastOnes(limits.sameActionNoChange)?.every((s) => !s.pageChanged && sameAction(s.action, last.action))) return `Did the same thing ${limits.sameActionNoChange} times and nothing changed.`;
  if (lastOnes(limits.anyActionNoChange)?.every((s) => !s.pageChanged)) return `Tried ${limits.anyActionNoChange} things and nothing changed.`;
  if (lastOnes(limits.saysStuck)?.every((s) => s.mood === 'stuck')) return `Felt stuck ${limits.saysStuck} times in a row.`;
  return null;
}
