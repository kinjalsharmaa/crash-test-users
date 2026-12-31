'use client';
// Keeps one test up to date on screen.
// Supabase says "something changed", then we ask the database what is true now. We also ask every few
// seconds, so if a message is lost or the internet drops, the page catches up by itself.
import { useCallback, useEffect, useRef, useState } from 'react';
import { db } from './browser-db.ts';
import { must } from './must.ts';
import { loadSample, sampleAt, sampleId, sampleLength } from './sample.ts';
import { hasEnded, type CheckRow, type FindingRow, type ProblemRow, type RunRow, type StepRow, type TestRow } from './types.ts';

export type LiveTest = { test: TestRow; runs: RunRow[]; steps: StepRow[]; problems: ProblemRow[]; findings: FindingRow[]; checks: CheckRow[]; mine: boolean /* false when you came through a share link */; recorded?: boolean /* the saved sample */ };
const askAgainMs = 3000;

/** `play` shows the saved sample as if it were happening now. */
export function useLiveTest(id: string, play = false) {
  const [data, setData] = useState<LiveTest | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'no_setup' | 'old_setup'>('loading');
  const [offline, setOffline] = useState(false);
  const again = useRef<() => void>(() => {});
  const player = useRef<{ ms: number; last: number; paused: boolean } | null>(null);

  useEffect(() => {
    if (id !== sampleId) return;
    let gone = false, timer: ReturnType<typeof setTimeout> | undefined;
    loadSample().then((s) => {
      if (gone) return;
      const p = (player.current = { ms: play ? 0 : Infinity, last: Date.now(), paused: false }), end = sampleLength(s);
      const show = () => {
        clearTimeout(timer);
        const now = Date.now();
        if (!p.paused) p.ms += now - p.last;
        p.last = now; p.ms = Math.min(p.ms, end);
        setData(sampleAt(s, p.ms, now, p.paused)); setState('ready');
        if (p.ms < end && !p.paused) timer = setTimeout(show, 500);
      };
      again.current = show; show();
    }, () => { if (!gone) setOffline(true); });
    return () => { gone = true; clearTimeout(timer); };
  }, [id, play]);

  useEffect(() => {
    if (id === sampleId) return;
    const d = db();
    if (!d) return setState('no_setup');
    let gone = false, busy = false, missed = false, timer: ReturnType<typeof setTimeout>;

    const load = async () => {
      if (gone) return;
      if (busy) { missed = true; return; } // one question at a time
      busy = true; clearTimeout(timer);
      let ended = false;
      try {
        // Someone who never started a test here can't own this one.
        const me = (await d.auth.getSession()).data.session?.user.id;
        if (!me) { setState('missing'); ended = true; return; }
        const of = (table: string) => d.from(table).select('*').eq('test_id', id);
        const [test] = await must<TestRow[]>(d.from('tests').select('*').eq('id', id));
        // The test and its runs come first: if they say "ended", every step and the report are already saved.
        const runs = test ? await must<RunRow[]>(of('tester_runs').order('created_at')) : [];
        if (gone) return;
        if (!test || !runs.length) { setState('missing'); ended = true; return; }
        const [steps, problems, findings, checks] = await Promise.all([must<StepRow[]>(of('steps').order('n')), must<ProblemRow[]>(of('problems').order('id')), must<FindingRow[]>(of('findings').order('place')), must<CheckRow[]>(of('checks').order('id'))]);
        if (gone) return;
        ended = test.report === 'ready' && runs.every((r) => hasEnded(r.status));
        setData({ test, runs, steps, problems, findings, checks, mine: test.owner === me }); setState('ready'); setOffline(false);
      } catch (error) {
        if (/uuid/.test(String(error))) { setState('missing'); ended = true; } else if (/schema cache|does not exist/.test(String(error))) setState('old_setup'); else setOffline(true);
      } finally {
        busy = false;
        if (missed) { missed = false; void load(); } else if (!ended && !gone) timer = setTimeout(load, askAgainMs);
      }
    };
    again.current = () => void load();
    void load();

    const channel = d.channel(`test-${id}`);
    for (const table of ['tests', 'tester_runs', 'steps', 'problems']) channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `${table === 'tests' ? 'id' : 'test_id'}=eq.${id}` }, () => void load());
    channel.subscribe();
    addEventListener('online', again.current);
    return () => { gone = true; clearTimeout(timer); removeEventListener('online', again.current); void d.removeChannel(channel); };
  }, [id]);

  const ask = useCallback(async (wanted: 'run' | 'pause' | 'stop') => {
    if (id === sampleId) { // nothing is really running: move through the recording
      const p = player.current;
      if (!p) return false;
      again.current(); // count the time up to now first
      p.paused = wanted === 'pause'; p.last = Date.now(); if (wanted === 'stop') p.ms = Infinity;
      again.current(); return true;
    }
    try { await must(db()!.rpc('ask_testers', { p_test: id, p_wanted: wanted })); again.current(); return true; } catch { setOffline(true); return false; }
  }, [id]);
  return { data, state, offline, ask };
}

/** Downloads a private screenshot and keeps it, so looking back is instant. */
export function useScreenshot(path: string | null) {
  const kept = useRef(new Map<string, string>());
  const [shown, setShown] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!path) return;
    if (path.startsWith(`${sampleId}/`)) return setShown({ path, url: `/${path}` });
    const have = kept.current.get(path);
    if (have) return setShown({ path, url: have });
    let gone = false;
    const load = async (tries: number) => {
      const { data } = await db()!.storage.from('screenshots').download(path);
      if (gone) return;
      if (!data) { if (tries < 5) setTimeout(() => void load(tries + 1), 1000 * tries); return; }
      const url = URL.createObjectURL(data);
      kept.current.set(path, url); setShown({ path, url });
    };
    void load(1);
    return () => { gone = true; };
  }, [path]);
  useEffect(() => { const all = kept.current; return () => { all.forEach((url) => URL.revokeObjectURL(url)); all.clear(); }; }, []);
  return shown; // the last picture stays up while the next one loads
}
