import { afterAll, beforeAll, expect, it } from 'vitest';
import { createFakeAI } from '../src/ai/fake.ts';
import { dailyLimits } from '../src/config/limits.ts';
import { must } from '../src/data/must.ts';
import type { FindingRow, MyTest, TestRow } from '../src/data/types.ts';
import { cleanUp } from '../src/worker/clean-up.ts';
import { moneyLeft, shareLimits } from '../src/worker/money.ts';
import { workerWorld } from './support/worker-world.ts';

let w: Awaited<ReturnType<typeof workerWorld>>;
beforeAll(async () => { w = await workerWorld(); }, 60_000);
afterAll(() => w.s.close());

it('compares a test with the last one like it, and never with a different one', async () => {
  const one = async (testers = ['lena']) => { const id = await w.start('demo', testers); for (const _ of testers) await w.go(); expect(await w.report()).toBe(id); return id; };
  const [first, second] = [await one(), await one()], other = await one(['omar']);
  const row = async (id: string) => (await must<TestRow[]>(w.visitor.from('tests').select('*').eq('id', id)))[0]!;
  const findings = (id: string) => must<FindingRow[]>(w.visitor.from('findings').select('*').eq('test_id', id).order('place'));
  expect((await row(first)).compared_with).toBeNull(); expect((await row(second)).compared_with).toBe(first); expect((await row(other)).compared_with).toBeNull();
  expect((await findings(second)).map((f) => f.same_as)).toEqual((await findings(first)).map((f) => f.id));
  expect((await must<MyTest[]>(w.visitor.rpc('my_tests'))).map((t) => [t.first_time, t.problems, t.earlier_problems])).toEqual([[false, 2, 0], [false, 2, 2], [true, 2, 0]]);
}, 90_000);

it('shares the limits, and stops real tests when the money is gone', async () => {
  expect(await shareLimits(w.worker)).toBe(true); expect(await moneyLeft(w.worker)).toBe(dailyLimits.spendADayUsd);
  const test = await w.start('practice');
  await w.s.db.query("insert into public.spending values ((now() at time zone 'utc')::date, $1)", [dailyLimits.spendADayUsd]);
  await w.go({ geminiKey: 'not-used', realAI: () => { throw new Error('the AI must not be asked'); } });
  expect(await w.run(test)).toMatchObject({ status: 'stopped', reason: 'spend_limit' }); await w.report();
  await w.s.db.exec('truncate public.spending');
}, 30_000);

it('lets one tester spend only what is left today', async () => {
  const test = await w.start('practice'); await w.s.db.query("insert into public.spending values ((now() at time zone 'utc')::date, $1)", [dailyLimits.spendADayUsd - 0.01]);
  await w.go({ geminiKey: 'not-used', realAI: () => ({ ...createFakeAI([{ thought: 'Hm', action: { name: 'wait', seconds: 0 } }]), costUsd: () => 0.02 }) });
  expect(await w.run(test)).toMatchObject({ status: 'stopped', reason: 'spend_limit' }); await w.report();
}, 30_000);

it('deletes the pictures of deleted and old tests, and leaves the rest', async () => {
  const mine = await must<{ id: string }[]>(w.visitor.from('tests').select('id').order('created_at')), [gone, old, keep] = mine.map((t) => t.id);
  await w.s.db.query('delete from public.tests where id = $1', [gone]); await w.s.db.query("update public.tests set created_at = now() - interval '31 days' where id = $1", [old]);
  expect(await cleanUp(w.worker)).toBe(2); expect(await cleanUp(w.worker)).toBe(0);
  const left = [...w.s.files.keys()]; expect(left.length).toBeGreaterThan(3); expect(left.every((f) => !f.startsWith(gone!) && !f.startsWith(old!))).toBe(true); expect(left.some((f) => f.startsWith(keep!))).toBe(true);
}, 30_000);
