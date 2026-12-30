// Shared by the worker tests: the real worker, a real hidden browser and the scripted demo, against the stand-in Supabase.
import { createClient } from '@supabase/supabase-js';
import { must } from '../../src/data/must.ts';
import type { RunRow, StepRow, TestRow } from '../../src/data/types.ts';
import { doReport } from '../../src/worker/do-report.ts';
import { doRun } from '../../src/worker/do-run.ts';
import { startFakeSupabase, testKeys } from './fake-supabase.ts';

const options = { auth: { persistSession: false, autoRefreshToken: false } };
export const until = async (ok: () => Promise<boolean>) => { for (let i = 0; i < 100; i++) { if (await ok()) return; await new Promise((d) => setTimeout(d, 100)); } throw new Error('waited too long'); };

export async function workerWorld() {
  const s = await startFakeSupabase();
  const worker = createClient(s.url, testKeys.secret, options), visitor = createClient(s.url, testKeys.publishable, options);
  await visitor.auth.signInAnonymously();
  return {
    s, visitor,
    worker,
    start: (kind = 'demo', testers = ['lena']) => must<string>(visitor.rpc('start_test', { p_kind: kind, p_link: kind === 'site' ? 'http://localhost/' : 'practice', p_task: 'Book two tickets', p_permission: true, p_testers: testers })),
    ask: (test: string, wanted: string) => must(visitor.rpc('ask_testers', { p_test: test, p_wanted: wanted })),
    go: async (more = {}) => doRun((await must<RunRow[]>(worker.rpc('take_next_run')))[0]!, { db: worker, model: 'none', headless: true, thinkMs: 0, ...more }),
    report: async (more = {}) => { const [test] = await must<TestRow[]>(worker.rpc('take_report')); if (test) await doReport(test, { db: worker, model: 'none', headless: true, ...more }); return test?.id; },
    run: (test: string) => must<RunRow>(visitor.from('tester_runs').select('*').eq('test_id', test).single()),
    steps: (test: string) => must<StepRow[]>(visitor.from('steps').select('*').eq('test_id', test).order('n')),
  };
}
