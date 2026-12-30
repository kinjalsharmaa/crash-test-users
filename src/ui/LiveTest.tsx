'use client';
// The live test: loads the test, then picks the right screen for it.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { hasEnded } from '../data/types.ts';
import { useLiveTest } from '../data/use-live-test.ts';
import { endingTitle } from './endings.ts';
import { LiveScreen } from './LiveScreen.tsx';
import { StateScreen } from './StateScreen.tsx';

export function LiveTest({ id }: { id: string }) {
  const { data, state, offline, ask } = useLiveTest(id);
  const [long, setLong] = useState(false);
  const waiting = data?.run.status === 'waiting';
  useEffect(() => { if (!waiting) return setLong(false); const t = setTimeout(() => setLong(true), 8000); return () => clearTimeout(t); }, [waiting]);
  const newTest = <Link className="btn p big" href="/new">Start a test</Link>;

  if (state === 'no_setup') return <StateScreen kind="error" title="Nearly there" line="Add your Supabase keys to .env.local, then start the app again." who="aarav" />;
  if (state === 'missing') return <StateScreen kind="empty" title="No test here" line="It may belong to someone else." who="rosa">{newTest}</StateScreen>;
  if (!data) return offline
    ? <StateScreen kind="error" title="You’re offline" line="Your test is safe. Still trying." who="lena" />
    : <StateScreen kind="loading" title="Opening the test" who="mei" />;
  if (data.run.looking_at === 0 && data.steps.length === 0) {
    if (hasEnded(data.run.status)) return <StateScreen kind="error" title={endingTitle(data.run, 'Lena')} line={data.run.message ?? undefined} who="omar">{newTest}</StateScreen>;
    return (
      <StateScreen kind="loading" title="Lena’s on her way" line={offline ? 'You’re offline. Still trying.' : long && waiting ? 'Still waiting. Is the worker running?' : waiting ? 'Waiting for a turn' : 'Opening the site'} who="lena">
        <button className="btn" onClick={() => void ask('stop')}>Cancel</button>
      </StateScreen>
    );
  }
  return <LiveScreen data={data} offline={offline} ask={ask} />;
}
