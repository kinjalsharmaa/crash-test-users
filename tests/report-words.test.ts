import { describe, expect, it } from 'vitest';
import type { StepRow } from '../src/data/types.ts';
import { changedNothing, headline, waits, withSpots } from '../src/ui/report-words.ts';

const r = (tester: string, status: string, reason: string | null = null) => ({ tester, status, reason }) as Parameters<typeof headline>[0][number];
const s = (n: number, more: Partial<StepRow> = {}) => ({ n, did: 'clicked "a"', page_changed: true, x: 10 * n, y: 0, seconds: n * 2, view: 1, ...more }) as StepRow;

describe('the words on the report', () => {
  it('sums up the testers', () => {
    expect(headline([r('lena', 'finished'), r('omar', 'finished'), r('rosa', 'stuck')])).toBe('2 of 3 testers finished. Rosa got stuck.');
    expect(headline([r('lena', 'finished'), r('omar', 'finished')])).toBe('Both testers finished.');
    expect(headline([r('lena', 'stuck')])).toBe('Lena got stuck.');
    expect(headline([r('lena', 'stuck'), r('omar', 'stopped', 'time_limit')])).toBe('None of the 2 testers finished. Lena got stuck. Omar had to stop.');
  });
  it('never counts a visit that was cut short', () => {
    expect(headline([r('lena', 'finished'), r('omar', 'stopped', 'ai_error')])).toBe('Lena finished.');
    expect(headline([r('omar', 'stopped', 'ai_error')])).toBe('No result this time.');
  });
  it('counts presses that changed nothing, but not looking around', () => expect(changedNothing([s(1, { page_changed: false }), s(2), s(3, { did: 'pressed Tab 5 times', page_changed: false }), s(4, { did: 'looked', page_changed: false })])).toBe(1));
  it('forgets the old spot on a new screen, and adds up waiting per place', () => {
    const w = withSpots([s(1), s(2, { x: null, y: null }), s(3, { x: null, y: null, view: 2 })]);
    expect(w.map((q) => q.spot)).toEqual([{ x: 10, y: 0 }, { x: 10, y: 0 }, null]);
    expect(waits(w, 5)).toEqual([{ x: 10, y: 0, seconds: 4 }]);
  });
});
