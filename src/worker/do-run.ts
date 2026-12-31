// Runs one waiting tester, saves every step as it happens, and listens for pause and stop.
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fakeProblems, fakeReport, fakeScripts } from '../../practice-site/fake-script.ts';
import { startPracticeSite } from '../../practice-site/server.ts';
import { createFakeAI } from '../ai/fake.ts';
import { createGemini } from '../ai/gemini.ts';
import type { TesterAI } from '../ai/types.ts';
import { limits, workerLimits } from '../config/limits.ts';
import { must } from '../data/must.ts';
import { practiceName, screenshotPath, type RunRow, type TestRow } from '../data/types.ts';
import { moneyLeft } from './money.ts';
import { runTester, type Reason } from '../run/run-tester.ts';
import { testers } from '../testers/index.ts';

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

export type WorkerOptions = { db: SupabaseClient; geminiKey?: string; model: string; headless: boolean; thinkMs?: number; log?: (line: string) => void; closing?: AbortSignal; realAI?: () => TesterAI /* lets tests stand in for Gemini */ };

/** The scripted demo. It uses no AI, and the website always labels it as scripted. */
export function demoAI(tester: string, thinkMs: number): TesterAI {
  const ai = createFakeAI(fakeScripts[tester] ?? [], fakeProblems[tester], fakeReport);
  return { ...ai, name: 'scripted demo', nextStep: async (q) => { await wait(thinkMs); return ai.nextStep(q); } };
}

export async function doRun(run: RunRow, o: WorkerOptions): Promise<void> {
  const { db, log = () => {} } = o;
  type Ending = { status: RunRow['status']; reason: Reason | 'worker_lost' | 'no_key' | 'not_saved' | 'broke'; message: string; [more: string]: unknown };
  const end = (e: Ending) => must(db.from('tester_runs').update({ ...e, ended_at: new Date().toISOString(), paused_at: null }).eq('id', run.id).in('status', ['running', 'paused']));
  const test = await must<TestRow>(db.from('tests').select('id, kind, link, task, created_at').eq('id', run.test_id).single());
  const tester = testers[run.tester];
  if (!tester) { await end({ status: 'stopped', reason: 'broke', message: 'This tester isn’t ready yet.' }); return; }
  if (test.kind !== 'demo' && !o.geminiKey) { await end({ status: 'stopped', reason: 'no_key', message: 'There’s no Gemini key yet.' }); return; }
  const left = test.kind === 'demo' ? 0 : await moneyLeft(db, run.id);
  if (test.kind !== 'demo' && left <= 0) { await end({ status: 'stopped', reason: 'spend_limit', message: 'Today’s AI spending limit is reached. Try again tomorrow.' }); return; }

  // Listen for pause and stop
  const stop = new AbortController();
  let paused = false, lastHeard = Date.now(), whyStopped: Ending | null = null, listening = true;
  const cutOff = (e: Ending | null) => { whyStopped ??= e; stop.abort(); };
  o.closing?.addEventListener('abort', () => cutOff({ status: 'stopped', reason: 'worker_lost', message: 'The worker was closed. What was saved is still here.' }));
  const listen = (async () => {
    while (listening) {
      const wanted = await must<string | null>(db.rpc('check_in', { p_run: run.id })).then((w) => { lastHeard = Date.now(); return w ?? 'stop'; }, () => 'unknown');
      if (!listening) break;
      if (wanted === 'stop') cutOff(null);
      if (Date.now() - lastHeard > workerLimits.silentMs) cutOff({ status: 'stopped', reason: 'not_saved', message: 'Lost touch with the database, so the test stopped.' });
      if (wanted === 'pause' || wanted === 'run') paused = wanted === 'pause';
      await wait(workerLimits.checkInMs);
    }
  })();
  const whilePaused = async () => {
    if (!paused) return;
    await must(db.rpc('set_paused', { p_run: run.id, p_paused: true })).catch(() => {});
    while (paused && !stop.signal.aborted) await wait(100);
    if (!stop.signal.aborted) await must(db.rpc('set_paused', { p_run: run.id, p_paused: false })).catch(() => {});
  };

  // Save things one after another, so step 2 never appears before step 1
  let saving = Promise.resolve();
  const save = (work: () => Promise<unknown>) => {
    saving = saving.then(async () => {
      for (let tries = 1; !whyStopped || whyStopped.reason !== 'not_saved'; tries++) {
        try { await work(); return; } catch (error) {
          log(`  could not save (${error instanceof Error ? error.message : error})`);
          if (tries >= workerLimits.saveTries) return cutOff({ status: 'stopped', reason: 'not_saved', message: 'A step couldn’t be saved, so the test stopped.' });
          await wait(400 * tries);
        }
      }
    });
  };

  const site = test.kind === 'site' ? null : await startPracticeSite();
  const folder = join('runs', `web-${run.id}`);
  try {
    const ai = test.kind === 'demo' ? demoAI(tester.id, o.thinkMs ?? workerLimits.demoThinkMs) : o.realAI?.() ?? createGemini(o.geminiKey!, o.model);
    save(() => must(db.from('tester_runs').update({ ai: ai.name }).eq('id', run.id)));
    log(`${tester.name} starts: ${test.kind === 'site' ? test.link : practiceName}${test.kind === 'demo' ? ' (scripted demo)' : ''}`);
    const r = await runTester({
      link: site?.url ?? test.link, allowLocal: site?.host, task: test.task, tester, ai, limits: test.kind === 'demo' ? limits : { ...limits, maxSpendUsd: Math.min(limits.maxSpendUsd, left) }, folder, headless: o.headless,
      control: { stop: stop.signal, whilePaused },
      onNote: (note) => log(`  (${note})`),
      onLook: (n, picture) => save(async () => {
        await must(db.storage.from('screenshots').upload(screenshotPath(test.id, run.id, n), picture, { contentType: 'image/png', upsert: true }));
        await must(db.from('tester_runs').update({ looking_at: n }).eq('id', run.id));
      }),
      onStep: (s) => {
        log(`  ${tester.name} ${s.n}. [${s.mood}] ${s.thought} -> ${s.did}`);
        save(() => must(db.from('steps').upsert({
          test_id: test.id, run_id: run.id, n: s.n, thought: s.thought, mood: s.mood, did: s.did, x: s.point?.x ?? null, y: s.point?.y ?? null,
          page_changed: s.pageChanged, page_url: site ? practiceName : s.pageUrl, seconds: s.seconds, view: s.view,
        }, { onConflict: 'run_id,n' })));
      },
    });
    if (r.problems.length) save(() => must(db.from('problems').insert(r.problems.map((p) => ({ test_id: test.id, run_id: run.id, title: p.title, why: p.why, seriousness: p.seriousness, steps: p.steps })))));
    await saving;
    const list = r.problemsError ? ` The problem list failed: ${r.problemsError}` : '';
    await end({
      ...((whyStopped as Ending | null) ?? { status: r.result, reason: r.reason, message: r.message + list }),
      input_tokens: r.usage.inputTokens, output_tokens: r.usage.outputTokens, cost_usd: r.costUsd, ai: r.ai,
    });
    // Nobody else in this test can get an answer today either, so don't send them in for nothing
    if (r.reason === 'ai_limit') await must(db.from('tester_runs').update({ status: 'stopped', reason: 'ai_limit', message: r.message, ended_at: new Date().toISOString() }).eq('test_id', test.id).eq('status', 'waiting'));
    log(`${tester.name} ${r.result}: ${r.message} About $${r.costUsd.toFixed(3)}.`);
  } catch (error) {
    log(`${tester.name}: something broke: ${error instanceof Error ? error.stack : error}`);
    await saving;
    await end({ status: 'stopped', reason: 'broke', message: 'Something broke on our side. What was saved is still here.' }).catch(() => {});
  } finally {
    listening = false;
    await listen;
    await site?.close();
    await rm(folder, { recursive: true, force: true }); // everything is in the database now
  }
}
