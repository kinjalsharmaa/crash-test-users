// The worker: a separate program that waits for tests and runs them. Start it with: npm run worker
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { workerLimits } from '../config/limits.ts';
import { must } from '../data/must.ts';
import type { RunRow, TestRow } from '../data/types.ts';
import { doReport } from './do-report.ts';
import { doRun } from './do-run.ts';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const env = (name: string) => process.env[name]?.trim() || undefined;
const url = env('NEXT_PUBLIC_SUPABASE_URL'), secret = env('SUPABASE_SECRET_KEY');
if (!url || !secret) {
  console.error('The worker needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local. The README shows where to find them.');
  process.exit(1);
}
if (secret.startsWith('sb_publishable_')) { console.error('SUPABASE_SECRET_KEY holds the publishable key. It needs the secret one.'); process.exit(1); }

const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const closing = new AbortController();
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { if (closing.signal.aborted) process.exit(1); console.log('Closing...'); closing.abort(); });

console.log('The worker is ready and waiting for tests. (Ctrl+C to stop)');
let lastProblem = '';
const options = { db, geminiKey: env('GEMINI_API_KEY'), model: env('AI_MODEL') ?? 'gemini-3.8-flash', headless: env('SHOW_BROWSER') !== 'yes', log: console.log, closing: closing.signal };

/** One place in the queue: it runs one tester (or writes one report) at a time. */
async function lane() { while (!closing.signal.aborted) {
  try {
    const [test] = await must<TestRow[]>(db.rpc('take_report'));
    if (test) { await doReport(test, options); continue; }
    const [run] = await must<RunRow[]>(db.rpc('take_next_run'));
    if (lastProblem) { console.log('Connected again.'); lastProblem = ''; }
    if (run) { await doRun(run, options); continue; }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message !== lastProblem) console.error(/schema cache/.test(message) ? 'The database needs an update: run supabase/setup.sql in Supabase. Still trying.' : `Can't reach the database: ${message}. Still trying.`);
    lastProblem = message;
  }
  await new Promise<void>((done) => { const t = setTimeout(done, workerLimits.lookForWorkMs); closing.signal.addEventListener('abort', () => { clearTimeout(t); done(); }, { once: true }); });
} }
await Promise.all(Array.from({ length: workerLimits.atOnce }, lane));
process.exit(0);
