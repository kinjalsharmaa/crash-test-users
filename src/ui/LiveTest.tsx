'use client';
// The live test: loads the test, then picks the right screen for it.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { hasEnded } from '../data/types.ts';
import { useLiveTest } from '../data/use-live-test.ts';
import { endingTitle } from './endings.ts';
import type { TesterId } from './Guy.tsx';
import { LiveScreen } from './LiveScreen.tsx';
import { list } from './report-words.ts';
import { testers } from '../testers/index.ts';
import { cantShow } from './cant-show.tsx';
import { StateScreen } from './StateScreen.tsx';

export function LiveTest({ id }: { id: string }) {
  const { data, state, offline, ask } = useLiveTest(id, true);
  const [long, setLong] = useState(false);
  const waiting = data?.runs.every((r) => r.status === 'waiting');
  useEffect(() => { if (!waiting) return setLong(false); const t = setTimeout(() => setLong(true), 8000); return () => clearTimeout(t); }, [waiting]);

  if (!data || state === 'old_setup') return cantShow(state, offline);
  const { runs } = data, first = runs[0]!, name = testers[first.tester]!.name;
  if (runs.every((r) => r.looking_at === 0) && data.steps.length === 0) {
    if (runs.every((r) => hasEnded(r.status))) return <StateScreen kind="error" title={endingTitle(first, name)} line={first.message ?? undefined} who="omar"><Link className="btn p big" href="/new">Start a test</Link></StateScreen>;
    return (
      <StateScreen kind="loading" title={runs.length === 1 ? `${name}’s on the way` : 'They’re on their way'} line={offline ? 'You’re offline. Still trying.' : long && waiting ? 'The testers are busy or offline. Watch the sample while you wait.' : waiting ? 'Waiting for a turn' : `${list(runs.filter((r) => r.status === 'running').map((r) => testers[r.tester]!.name)) || name} first`} who={first.tester as TesterId}>
        {long && waiting && <Link className="btn p" href="/test/sample">Watch the sample</Link>}
        <button className="btn" onClick={() => void ask('stop')}>Cancel</button>
      </StateScreen>
    );
  }
  return <LiveScreen data={data} offline={offline} ask={ask} />;
}
