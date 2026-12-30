import { afterAll, beforeAll, expect, it } from 'vitest';
import { until, workerWorld } from './support/worker-world.ts';

let w: Awaited<ReturnType<typeof workerWorld>>;
beforeAll(async () => { w = await workerWorld(); }, 60_000);
afterAll(() => w.s.close());

it('really pauses the browser, then carries on', async () => {
  const test = await w.start(), going = w.go({ thinkMs: 300 });
  await until(async () => (await w.steps(test)).length >= 1);
  await w.ask(test, 'pause');
  await until(async () => (await w.run(test)).status === 'paused');
  await new Promise((d) => setTimeout(d, 400));
  const before = (await w.steps(test)).length;
  await new Promise((d) => setTimeout(d, 2500));
  expect((await w.steps(test)).length).toBe(before);
  await w.ask(test, 'run');
  await going;
  const r = await w.run(test);
  expect(r.status).toBe('finished');
  expect(Number(r.paused_seconds)).toBeGreaterThan(2);
}, 40_000);

it('stops while the AI is still thinking', async () => {
  const test = await w.start(), going = w.go({ thinkMs: 60_000 });
  await until(async () => (await w.run(test)).looking_at === 1);
  await w.ask(test, 'stop');
  const pressed = Date.now(); await going;
  expect(Date.now() - pressed).toBeLessThan(5000);
  expect(await w.run(test)).toMatchObject({ status: 'stopped', reason: 'user_stopped' });
}, 30_000);

