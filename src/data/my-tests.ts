'use client';
// The list of your own tests, and what is needed to compare two of them.
import { useEffect, useState } from 'react';
import { db } from './browser-db.ts';
import { must } from './must.ts';
import type { FindingRow, MyTest, RunRow, TestRow } from './types.ts';

type State = 'loading' | 'ready' | 'offline' | 'no_setup' | 'old_setup';
export function useMyTests(userId: string | null | undefined) { // undefined = not known yet, null = nobody
  const [tests, setTests] = useState<MyTest[] | null>(null), [state, setState] = useState<State>('loading');
  useEffect(() => {
    const d = db();
    if (!d) return setState('no_setup');
    if (userId === undefined) return;
    if (userId === null) { setTests([]); return setState('ready'); }
    let gone = false, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const all = await must<MyTest[]>(d.rpc('my_tests'));
        if (gone) return;
        setTests(all); setState('ready');
        if (all.some((t) => t.report !== 'ready')) timer = setTimeout(load, 5000); // one is still going
      } catch (e) {
        if (gone) return;
        if (/schema cache|find the function/i.test(String(e))) return setState('old_setup');
        setState('offline'); timer = setTimeout(load, 5000);
      }
    };
    void load();
    return () => { gone = true; clearTimeout(timer); };
  }, [userId]);
  return { tests, state };
}

export type Side = { test: TestRow; runs: Pick<RunRow, 'tester' | 'status' | 'reason'>[]; findings: Pick<FindingRow, 'id' | 'same_as'>[] };
/** One test of a comparison. Null while loading, or when you may not read it. */
export function useSide(id: string | null | undefined) {
  const [side, setSide] = useState<Side | null>(null);
  useEffect(() => {
    setSide(null);
    const d = db();
    if (!id || !d) return;
    let gone = false;
    Promise.all([must<TestRow[]>(d.from('tests').select('*').eq('id', id)), must<RunRow[]>(d.from('tester_runs').select('*').eq('test_id', id).order('created_at')), must<FindingRow[]>(d.from('findings').select('*').eq('test_id', id))])
      .then(([[test], runs, findings]) => { if (!gone && test) setSide({ test, runs, findings }); }, () => {});
    return () => { gone = true; };
  }, [id]);
  return side;
}
