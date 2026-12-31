// npm run sample:save <test id>  -  Turns one finished practice test into the public sample in public/sample.
// Only the practice site is allowed: other people's websites don't belong in our public files.
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';
import { must } from '../data/must.ts';
import { sampleId } from '../data/sample.ts';
import { hasEnded, screenshotPath, type CheckRow, type FindingRow, type ProblemRow, type RunRow, type StepRow, type TestRow } from '../data/types.ts';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const stop = (why: string): never => { console.error(why); process.exit(1); };
const id = process.argv[2] ?? stop('Say which test: npm run sample:save <test id>. The id is in the address of the test.');
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
const of = <T>(table: string, by: string) => must<T[]>(db.from(table).select('*').eq('test_id', id).order(by));

const [test] = await must<TestRow[]>(db.from('tests').select('*').eq('id', id));
if (!test) stop('That test doesn’t exist.');
if (test!.kind === 'site') stop('Only a test of the practice site can be the public sample.');
const runs = await of<RunRow>('tester_runs', 'created_at');
if (test!.report !== 'ready' || !runs.every((r) => hasEnded(r.status) && r.started_at && r.looking_at > 0)) stop('Every tester must have finished, and the report must be ready.');

// Real ids and the owner stay private: a tester's name is enough here
const name = new Map(runs.map((r) => [r.id, r.tester])), renamed = <T extends { run_id: string }>(rows: T[]) => rows.map((r) => ({ ...r, test_id: sampleId, run_id: name.get(r.run_id)! }));
const sample = {
  test: { id: sampleId, owner: '', kind: test!.kind, link: test!.link, task: test!.task, created_at: test!.created_at, report: 'ready', report_note: test!.report_note },
  runs: runs.map((r) => ({ id: r.tester, test_id: sampleId, tester: r.tester, status: r.status, wanted: 'run', reason: r.reason, message: r.message, looking_at: r.looking_at, created_at: r.created_at, started_at: r.started_at, ended_at: r.ended_at, paused_at: null, paused_seconds: r.paused_seconds, worker_seen_at: null, ai: r.ai, cost_usd: r.cost_usd })),
  steps: renamed(await of<StepRow>('steps', 'n')), problems: renamed(await of<ProblemRow>('problems', 'id')),
  findings: (await of<FindingRow>('findings', 'place')).map((f) => ({ ...f, test_id: sampleId, same_as: null })), checks: (await of<CheckRow>('checks', 'id')).map((c) => ({ ...c, test_id: sampleId })),
};
const pictures = await Promise.all(runs.flatMap((r) => Array.from({ length: r.looking_at }, async (_, i) => {
  const { data } = await db.storage.from('screenshots').download(screenshotPath(id, r.id, i + 1));
  return data ? { tester: r.tester, path: screenshotPath(sampleId, r.tester, i + 1), png: Buffer.from(await data.arrayBuffer()) } : stop(`A screenshot is missing (${r.tester}, step ${i + 1}). The old sample was kept.`);
})));
await rm('public/sample', { recursive: true, force: true });
for (const r of runs) await mkdir(`public/sample/${r.tester}`, { recursive: true });
for (const p of pictures) await writeFile(`public/${p.path}`, p.png);
await writeFile('public/sample/test.json', JSON.stringify(sample));
console.log(`Saved ${runs.length} testers, ${sample.steps.length} steps and ${pictures.length} screenshots in public/sample (${test!.kind === 'demo' ? 'scripted demo' : 'real AI test'}).`);
