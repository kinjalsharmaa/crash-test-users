import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { sampleAt, sampleLength, type Sample } from '../src/data/sample.ts';
import { screenshotPath } from '../src/data/types.ts';

const s = JSON.parse(readFileSync('public/sample/test.json', 'utf8')) as Sample, now = Date.parse('2027-01-05T10:00:00Z');

it('plays the sample in order, and never shows what has not happened yet', () => {
  let before = 0;
  for (let ms = 0; ms <= sampleLength(s); ms += 500) {
    const d = sampleAt(s, ms, now);
    expect(d.steps.length).toBeGreaterThanOrEqual(before); before = d.steps.length;
    for (const r of d.runs) {
      const n = d.steps.filter((q) => q.run_id === r.id).length;
      if (r.status === 'waiting') expect([n, r.looking_at]).toEqual([0, 0]);
      if (r.status === 'running') { expect(r.looking_at - n).toBeLessThanOrEqual(1); expect(d.problems.some((p) => p.run_id === r.id)).toBe(false); expect(Date.parse(r.started_at!)).toBeLessThanOrEqual(now); }
    }
    if (d.test.report !== 'ready') expect([d.findings, d.checks]).toEqual([[], []]);
  }
});
it('ends with exactly what was saved', () => {
  const d = sampleAt(s, sampleLength(s), now);
  expect(d.runs.map((r) => r.status)).toEqual(s.runs.map((r) => r.status));
  expect([d.steps, d.problems, d.findings, d.checks, d.test.report]).toEqual([s.steps, s.problems, s.findings, s.checks, 'ready']);
});
it('has every screenshot, and nothing private', () => {
  for (const r of s.runs) for (let n = 1; n <= r.looking_at; n++) expect(existsSync(`public/${screenshotPath(s.test.id, r.id, n)}`)).toBe(true);
  const text = JSON.stringify(s);
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/); expect(text).not.toMatch(/@/); expect(s.test.owner).toBe(''); expect(s.test.kind).not.toBe('site');
});
