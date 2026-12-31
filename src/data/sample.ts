// The saved sample test: a finished test, kept as plain files in public/sample. It needs no database, no worker and no AI.
// On the live screen it plays again at its real speed. Everywhere else you get the whole test at once.
import type { LiveTest } from './use-live-test.ts';

export const sampleId = 'sample';
export type Sample = Omit<LiveTest, 'mine' | 'recorded'>;

let kept: Promise<Sample> | null = null;
export const loadSample = () => (kept ??= fetch('/sample/test.json').then((r) => { if (!r.ok) throw new Error('no sample'); return r.json() as Promise<Sample>; }).catch((e) => { kept = null; throw e; }));

const at = (time: string | null) => (time ? Date.parse(time) : 0);
export const sampleLength = (s: Sample) => Math.max(...s.runs.map((r) => at(r.ended_at))) - Math.min(...s.runs.map((r) => at(r.started_at))) + 1500; // a moment for the report

/** What the screen showed this many milliseconds in. Times are moved, so it looks like it started just now. */
export function sampleAt(s: Sample, ms: number, now: number, paused = false): LiveTest {
  const first = Math.min(...s.runs.map((r) => at(r.started_at))), moved = (time: string | null) => new Date(at(time) - first + now - ms).toISOString();
  const startOf = new Map(s.runs.map((r) => [r.id, at(r.started_at) - first]));
  const happened = (q: Sample['steps'][number]) => startOf.get(q.run_id)! + Number(q.seconds) * 1000 <= ms;
  const runs = s.runs.map((r) => {
    const from = at(r.started_at) - first, to = at(r.ended_at) - first;
    if (ms < from) return { ...r, status: 'waiting' as const, reason: null, message: null, looking_at: 0, started_at: null, ended_at: null, wanted: 'run' as const };
    if (ms >= to) return { ...r, started_at: moved(r.started_at), ended_at: moved(r.ended_at) };
    const done = s.steps.filter((q) => q.run_id === r.id && happened(q)).length;
    return { ...r, status: paused ? 'paused' as const : 'running' as const, wanted: paused ? 'pause' as const : 'run' as const, reason: null, message: null, looking_at: Math.min(done + 1, r.looking_at), started_at: moved(r.started_at), ended_at: null, paused_at: paused ? new Date(now).toISOString() : null };
  });
  const over = (id: string) => ms >= at(s.runs.find((r) => r.id === id)!.ended_at) - first;
  const ready = ms >= sampleLength(s);
  return {
    test: { ...s.test, report: ready ? 'ready' : 'waiting' }, runs, mine: false, recorded: true,
    steps: s.steps.filter((q) => over(q.run_id) || happened(q)),
    problems: s.problems.filter((p) => over(p.run_id)), findings: ready ? s.findings : [], checks: ready ? s.checks : [],
  };
}
