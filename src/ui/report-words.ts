// Turns saved results into the few words on the report. No screen code here, so it is easy to test.
import type { FindingRow, ProblemRow, RunRow, StepRow } from '../data/types.ts';
import { testers } from '../testers/index.ts';
import { isComplete } from './endings.ts';

const nameOf = (r: Pick<RunRow, 'tester'>) => testers[r.tester]?.name ?? r.tester;
export const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const siteName = (t: { kind: string; link: string }) => (t.kind === 'site' ? new URL(t.link).host : 'Palm Cinema');
export const dayOf = (iso: string, year = false) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });

type Result = Pick<RunRow, 'tester' | 'status' | 'reason'>;
/** Who finished, who got stuck, and whose run says nothing about the website. */
export function sortResults<T extends Result>(runs: T[]) {
  const counted = runs.filter(isComplete);
  return { counted, finished: counted.filter((r) => r.status === 'finished'), stuck: counted.filter((r) => r.status === 'stuck'), stopped: counted.filter((r) => r.status !== 'finished' && r.status !== 'stuck'), cutShort: runs.filter((r) => !isComplete(r)) };
}
export function headline(runs: Result[]): string {
  const { counted, finished, stuck, stopped } = sortResults(runs), all = counted.length;
  if (!all) return runs.some((r) => r.reason === 'user_stopped') ? 'You stopped the test.' : runs.some((r) => r.reason === 'ai_limit') ? 'Out of AI for today.' : 'No result this time.';
  const parts = [];
  if (all === 1 && finished.length) return `${nameOf(finished[0]!)} finished.`;
  if (all > 1) parts.push(finished.length === all ? (all === 2 ? 'Both testers finished.' : `All ${all} testers finished.`) : finished.length ? `${finished.length} of ${all} testers finished.` : `None of the ${all} testers finished.`);
  if (stuck.length) parts.push(`${list(stuck.map(nameOf))} got stuck.`);
  if (stopped.length) parts.push(`${list(stopped.map(nameOf))} had to stop.`);
  return parts.join(' ');
}

/** What changed between two tests. "Not seen" never says fixed: the testers may just have missed it. */
export function whatChanged(before: { runs: Result[]; findings: { id: number }[] }, after: { runs: Result[]; findings: { same_as?: number | null }[] }): string[] {
  const again = new Set(after.findings.flatMap((f) => (f.same_as ? [String(f.same_as)] : [])));
  const still = before.findings.filter((f) => again.has(String(f.id))).length, unseen = before.findings.length - still, fresh = after.findings.filter((f) => !f.same_as).length;
  const was = (r: Result) => before.runs.find((b) => b.tester === r.tester)?.status, names = (rs: Result[]) => list(rs.map(nameOf));
  const through = after.runs.filter((r) => r.status === 'finished' && was(r) === 'stuck'), worse = after.runs.filter((r) => r.status === 'stuck' && was(r) === 'finished'), stuck = after.runs.filter((r) => r.status === 'stuck' && was(r) === 'stuck');
  return [unseen && `${unseen} not seen this time`, still && `${still} still there`, fresh && `${fresh} new`, through.length && `${names(through)} got through this time`, worse.length && `${names(worse)} got stuck this time`, stuck.length && `${names(stuck)} still stuck`].filter((x): x is string => !!x);
}

export type Proof = { problem: ProblemRow; run: RunRow; name: string; steps: StepRow[]; lead: StepRow };
/** The saved steps behind a problem in the report. Testers who got stuck come first. */
export function proofsOf(finding: Pick<FindingRow, 'problems'>, data: { runs: RunRow[]; steps: StepRow[]; problems: ProblemRow[] }): Proof[] {
  return finding.problems.flatMap((id) => {
    const problem = data.problems.find((p) => String(p.id) === String(id)), run = data.runs.find((r) => r.id === problem?.run_id);
    const steps = data.steps.filter((s) => s.run_id === run?.id && problem!.steps.includes(s.n)).sort((a, b) => a.n - b.n);
    if (!problem || !run || !steps.length) return [];
    return [{ problem, run, name: nameOf(run), steps, lead: steps.findLast((s) => s.x !== null) ?? steps.at(-1)! }];
  }).sort((a, b) => Number(b.run.status === 'stuck') - Number(a.run.status === 'stuck'));
}

/** Clicks, taps and key presses that press something. Moving with Tab is not one of them. */
export const isPress = (s: Pick<StepRow, 'did'>) => /^(clicked|tapped|double-clicked|pressed (Enter|Space))/.test(s.did);
export const changedNothing = (steps: StepRow[]) => steps.filter((s) => isPress(s) && !s.page_changed).length;
/** Where the tester was at each step. Steps without a position keep the last one. */
export function withSpots(steps: StepRow[]) {
  let last: { x: number; y: number } | null = null, view = 0;
  return steps.map((s, i) => {
    if (s.view !== view) { last = null; view = s.view; } // a new screen: the old spot means nothing here
    if (s.x !== null && s.y !== null) last = { x: s.x, y: s.y };
    return { ...s, spot: last, waited: Math.max(0, Number(s.seconds) - Number(steps[i - 1]?.seconds ?? 0)) };
  });
}
/** Adds up the waiting time per place, joining places that nearly touch. */
export function waits(steps: ReturnType<typeof withSpots>, near: number) {
  const places: { x: number; y: number; seconds: number }[] = [];
  for (const s of steps) {
    if (!s.spot) continue;
    const place = places.find((p) => Math.hypot(p.x - s.spot!.x, p.y - s.spot!.y) < near);
    if (place) place.seconds += s.waited; else places.push({ ...s.spot, seconds: s.waited });
  }
  return places.sort((a, b) => b.seconds - a.seconds);
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const spokenTime = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s` : `${Math.round(s)} s`);
/** How long a run took, without the time it was paused. */
export const secondsOf = (r: RunRow, now = Date.now()) => !r.started_at ? 0
  : Math.max(0, ((r.ended_at ? Date.parse(r.ended_at) : r.paused_at ? Date.parse(r.paused_at) : now) - Date.parse(r.started_at)) / 1000 - Number(r.paused_seconds));
