import { afterAll, beforeAll, expect, it } from 'vitest';
import { createFakeAI } from '../src/ai/fake.ts';
import { AIError } from '../src/ai/types.ts';
import { must } from '../src/data/must.ts';
import type { CheckRow, FindingRow, ProblemRow, RunRow } from '../src/data/types.ts';
import { workerWorld } from './support/worker-world.ts';

let w: Awaited<ReturnType<typeof workerWorld>>;
beforeAll(async () => { w = await workerWorld(); }, 60_000);
afterAll(() => w.s.close());

it('saves every step, screenshot and proven problem', async () => {
  const test = await w.start(); await w.go();
  expect(await w.run(test)).toMatchObject({ status: 'finished', reason: 'final_step', ai: 'scripted demo', looking_at: 8 });
  const saved = await w.steps(test);
  expect(saved.map((x) => x.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect(saved[4]).toMatchObject({ did: 'clicked "Seat E4"', page_changed: false, page_url: 'Palm Cinema practice site' });
  const problems = await must<ProblemRow[]>(w.visitor.from('problems').select('*').eq('test_id', test));
  expect(problems.map((p) => p.steps)).toEqual([[5, 6], [3]]);
  expect(await w.report()).toBe(test); // so the next test starts clean
  const picture = await w.visitor.storage.from('screenshots').download(`${test}/${(await w.run(test)).id}/step-05.png`);
  expect(picture.data!.size).toBeGreaterThan(5000);
}, 40_000);

it('checks the link again itself, and says when there is no key', async () => {
  let test = await w.start('site'); await w.go({ geminiKey: 'not-used' });
  expect(await w.run(test)).toMatchObject({ status: 'stopped', reason: 'private' });
  expect(await w.report()).toBe(test); // a test that never got in still ends with an (empty) report
  test = await w.start('practice'); await w.go();
  expect(await w.run(test)).toMatchObject({ status: 'stopped', reason: 'no_key' });
}, 30_000);


it('sends nobody else in once the AI allowance for today is gone', async () => {
  while (await w.report()); // finish the reports of the tests above first
  const test = await w.start('practice', ['lena', 'omar', 'rosa']);
  await w.go({ geminiKey: 'not-used', realAI: () => ({ ...createFakeAI([]), nextStep: async () => { throw Object.assign(new AIError('Used up.'), { usedUp: true }); } }) });
  const runs = await must<RunRow[]>(w.visitor.from('tester_runs').select('*').eq('test_id', test));
  expect(runs.map((r) => [r.status, r.reason, r.message])).toEqual(Array(3).fill(['stopped', 'ai_limit', 'Used up.']));
  expect(await w.report()).toBe(test);
}, 30_000);
