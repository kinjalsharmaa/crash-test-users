// Writes the report once every tester has ended: joins duplicates, adds fixes, and runs the automatic check.
import { startPracticeSite } from '../../practice-site/server.ts';
import { createGemini } from '../ai/gemini.ts';
import { AIError, type Problem, type ReportGroup } from '../ai/types.ts';
import { checkAccess } from '../browser/check-access.ts';
import { must } from '../data/must.ts';
import { screenshotPath, type FindingRow, type ProblemRow, type RunRow, type TestRow } from '../data/types.ts';
import { makeReport } from '../run/make-report.ts';
import { isComplete } from '../ui/endings.ts';
import { testers } from '../testers/index.ts';
import { demoAI, type WorkerOptions } from './do-run.ts';
import { moneyLeft } from './money.ts';

/** The newest earlier test that can be fairly compared: same person, site, task and testers, and nobody was cut short. */
async function findEarlier(test: TestRow, runs: RunRow[], db: WorkerOptions['db']): Promise<{ id: string; findings: FindingRow[] } | null> {
  const who = (all: RunRow[]) => all.map((r) => r.tester).sort().join();
  if (!runs.every(isComplete)) return null;
  const same = await must<TestRow[]>(db.from('tests').select('*').eq('owner', test.owner).eq('kind', test.kind).eq('link', test.link).order('created_at', { ascending: false }));
  for (const old of same.filter((t) => t.created_at < test.created_at && t.report === 'ready' && t.task.toLowerCase() === test.task.toLowerCase()).slice(0, 10)) {
    const oldRuns = await must<RunRow[]>(db.from('tester_runs').select('*').eq('test_id', old.id));
    if (who(oldRuns) === who(runs) && oldRuns.every(isComplete)) return { id: old.id, findings: await must<FindingRow[]>(db.from('findings').select('*').eq('test_id', old.id).order('place')) };
  }
  return null;
}

export async function doReport(test: TestRow, o: WorkerOptions): Promise<void> {
  const { db, log = () => {} } = o, notes: string[] = [];
  let cost = 0;
  try {
    const runs = await must<RunRow[]>(db.from('tester_runs').select('*').eq('test_id', test.id));
    const rows = await must<ProblemRow[]>(db.from('problems').select('*').eq('test_id', test.id).order('id'));
    const found = rows.map((p) => ({ ...p, tester: runs.find((r) => r.id === p.run_id)!.tester }));

    const earlier = 'compared_with' in test ? await findEarlier(test, runs, db) : null; // an older database can't compare yet

    const suggest = async (): Promise<ReportGroup[] | null> => {
      if (!found.length) return null;
      const ai = test.kind === 'demo' ? demoAI('', 0) : o.geminiKey ? createGemini(o.geminiKey, o.model) : null;
      if (!ai) return null;
      if (!ai.isFake && (await moneyLeft(db)) <= 0) { notes.push('No fixes: today’s AI spending limit is reached.'); return null; }
      // Show the AI the page for the first few problems, worst first, to keep the cost down
      const serious = { serious: 0, medium: 1, small: 2 } as const;
      const show = found.map((p, i) => ({ p, number: i + 1 })).sort((a, b) => serious[a.p.seriousness] - serious[b.p.seriousness]).slice(0, 4);
      const screenshots = ai.isFake ? [] : (await Promise.all(show.map(async ({ p, number }) => {
        const { data } = await db.storage.from('screenshots').download(screenshotPath(test.id, p.run_id, p.steps[0]!));
        return data ? [{ number, png: Buffer.from(await data.arrayBuffer()) }] : [];
      }))).flat();
      try {
        const r = await ai.writeReport({ task: test.task, screenshots, earlier: earlier?.findings.map((f, i) => ({ number: i + 1, title: f.title, why: f.why })), problems: found.map((p, i) => ({ number: i + 1, tester: testers[p.tester]!.name, title: p.title, why: p.why, seriousness: p.seriousness as Problem['seriousness'] })) });
        cost = ai.costUsd(r.usage);
        return r.groups;
      } catch (error) {
        if (!(error instanceof AIError)) throw error;
        cost = ai.costUsd(error.usage);
        log(`  The AI couldn't suggest fixes: ${error.message}`);
        notes.push('The AI couldn’t suggest fixes this time.');
        return null;
      }
    };
    // The automatic check only makes sense if at least one tester got in, and nobody pressed Stop
    const check = async () => {
      if (!runs.some((r) => r.looking_at > 0) || runs.some((r) => r.reason === 'user_stopped')) return;
      const site = test.kind === 'site' ? null : await startPracticeSite();
      try {
        const checks = await checkAccess({ link: site?.url ?? test.link, allowLocal: site?.host, screen: testers.lena!, headless: o.headless });
        if (!checks) notes.push('The automatic check couldn’t run on this page.');
        await must(db.from('checks').delete().eq('test_id', test.id));
        if (checks?.length) await must(db.from('checks').insert(checks.map((c) => ({ ...c, test_id: test.id }))));
      } finally { await site?.close(); }
    };
    const [groups] = await Promise.all([suggest(), check()]);
    const findings = makeReport(found, groups, earlier?.findings);
    const compared = earlier && (groups || !found.length || !earlier.findings.length) ? earlier.id : null; // only claim a comparison that was really made
    await must(db.from('findings').delete().eq('test_id', test.id)); // in case a crashed worker left half a report
    if (findings.length) await must(db.from('findings').insert(findings.map(({ sameAs, ...f }, i) => ({ ...f, test_id: test.id, place: i + 1, ...(compared ? { same_as: sameAs } : {}) }))));
    await must(db.from('tests').update({ report: 'ready', report_note: notes.join(' ') || null, report_cost_usd: cost, ...(compared ? { compared_with: compared } : {}) }).eq('id', test.id));
    log(`Report ready: ${findings.length} ${findings.length === 1 ? 'problem' : 'problems'}. About $${cost.toFixed(3)}.`);
  } catch (error) {
    // Left as "writing": the queue hands it out again after a few minutes
    log(`The report could not be saved: ${error instanceof Error ? error.message : error}`);
  }
}
