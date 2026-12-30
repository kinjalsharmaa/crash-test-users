// The screens every test page shares while there is nothing to show yet.
import Link from 'next/link';
import type { useLiveTest } from '../data/use-live-test.ts';
import { StateScreen } from './StateScreen.tsx';

export function cantShow(state: ReturnType<typeof useLiveTest>['state'], offline: boolean) {
  if (state === 'no_setup') return <StateScreen kind="error" title="Nearly there" line="Add your Supabase keys to .env.local, then start the app again." who="aarav" />;
  if (state === 'old_setup') return <StateScreen kind="error" title="One update needed" line="Run supabase/setup.sql in Supabase again. Your tests stay." who="aarav" />;
  if (state === 'missing') return <StateScreen kind="empty" title="No test here" line="It may belong to someone else." who="rosa"><Link className="btn p big" href="/new">Start a test</Link></StateScreen>;
  return offline ? <StateScreen kind="error" title="You’re offline" line="Your test is safe. Still trying." who="lena" /> : <StateScreen kind="loading" title="Opening the test" who="mei" />;
}
