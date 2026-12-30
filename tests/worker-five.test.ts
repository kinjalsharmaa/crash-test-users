import { afterAll, beforeAll, expect, it } from 'vitest';
import { must } from '../src/data/must.ts';
import type { CheckRow, FindingRow, ProblemRow, RunRow, TestRow } from '../src/data/types.ts';
import { workerWorld } from './support/worker-world.ts';

let w: Awaited<ReturnType<typeof workerWorld>>;
beforeAll(async () => { w = await workerWorld(); }, 60_000);
afterAll(() => w.s.close());

it('sends in five testers and writes one report, with proof for every problem', async () => {
  const test = await w.start('demo', ['lena', 'omar', 'mei', 'aarav', 'rosa']);
  const lane = async (n: number) => { for (let i = 0; i < n; i++) await w.go(); };
  await Promise.all([lane(3), lane(2)]);
  expect(await w.report()).toBe(test);
  const all = <T>(table: string) => must<T[]>(w.visitor.from(table).select('*').eq('test_id', test));
  const [runs, problems, findings, checks, [saved]] = await Promise.all([all<RunRow>('tester_runs'), all<ProblemRow>('problems'), must<FindingRow[]>(w.visitor.from('findings').select('*').eq('test_id', test).order('place')), all<CheckRow>('checks'), must<TestRow[]>(w.visitor.from('tests').select('*').eq('id', test))]);
  expect(saved).toMatchObject({ report: 'ready', report_note: null });
  expect(Object.fromEntries(runs.map((r) => [r.tester, r.status]))).toEqual({ lena: 'finished', omar: 'finished', mei: 'finished', aarav: 'stuck', rosa: 'stuck' });

  expect(findings.map((f) => f.title)).toEqual(['A chosen seat looks free', 'Continue is easy to miss', 'Concession is not explained', 'Seats are too small on a phone', 'The calendar takes too many key presses']);
  expect(findings[0]).toMatchObject({ seriousness: 'serious' });
  expect(findings[0]!.problems).toHaveLength(4); // Lena, Mei, Aarav and Rosa all said it
  expect(findings.flatMap((f) => f.problems).map(Number).sort()).toEqual(problems.map((p) => Number(p.id)).sort());
  for (const p of problems) for (const n of p.steps) {
    const picture = await w.visitor.storage.from('screenshots').download(`${test}/${p.run_id}/step-${String(n).padStart(2, '0')}.png`);
    expect(picture.data!.size, `${p.title}, step ${n}`).toBeGreaterThan(3000);
  }
  expect(checks.length).toBeGreaterThan(0); // axe-core really ran: the pale Continue button has too little contrast
  expect(checks.map((c) => c.rule)).toContain('color-contrast');
}, 60_000);
