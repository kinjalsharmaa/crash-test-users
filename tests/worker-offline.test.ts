import { afterAll, beforeAll, expect, it } from 'vitest';
import { until, workerWorld } from './support/worker-world.ts';

let w: Awaited<ReturnType<typeof workerWorld>>;
beforeAll(async () => { w = await workerWorld(); }, 60_000);
afterAll(() => w.s.close());

it('carries on after the database drops for a moment', async () => {
  const test = await w.start(), going = w.go({ thinkMs: 200 });
  await until(async () => (await w.steps(test)).length >= 2);
  w.s.state.down = true; await new Promise((d) => setTimeout(d, 900)); w.s.state.down = false;
  await going;
  expect((await w.steps(test)).map((x) => x.n)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  expect((await w.run(test)).status).toBe('finished');
}, 40_000);
