'use client';
// Sign in with GitHub. No password is ever typed here.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { finishSignIn, goToGitHub, useMe } from '../data/account.ts';
import { Guy } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { StateScreen } from './StateScreen.tsx';
import { TopBar } from './TopBar.tsx';

export function SignIn() {
  const { state } = useMe(), router = useRouter(), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  useEffect(() => { if (state === 'member') router.replace('/tests'); }, [state, router]);
  useEffect(() => { const back = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); }; addEventListener('pageshow', back); return () => removeEventListener('pageshow', back); }, []); // came back with the Back button
  const go = async () => { if (busy) return; setBusy(true); setProblem(''); const p = await goToGitHub(); if (p) { setProblem(p); setBusy(false); } };
  return (
    <><TopBar current="signin" /><main className="sp2">
      <div className="lf"><h1 className="h1">Come on in</h1><p className="mb-8 mt-5 text-2xl font-semibold">No password needed.</p>
        <button className="btn p big" onClick={() => void go()} aria-busy={busy}>{busy ? 'Opening GitHub…' : 'Continue with GitHub'}</button>
        {problem && <p className="err" role="alert"><Icon name="cross" />{problem}</p>}
        {state === 'guest' && <p className="mt-5 text-lg font-semibold">The tests you ran here come with you.</p>}
        <p className="mt-7 font-bold"><Link href="/new">Try a test without signing in</Link></p></div>
      <div className="rt" aria-hidden="true"><div style={{ left: 36, top: 300 }}><Guy id="omar" width={320} head off={7} look={[-6, 1]} /></div><div style={{ left: 330, top: 70 }}><Guy id="lena" width={280} head off={0} look={[-6, 1]} /></div><div style={{ left: 230, top: 430 }}><Guy id="rosa" width={440} head off={0} look={[-6, 1]} /></div></div>
    </main></>
  );
}

/** Where GitHub sends you back to. */
export function SignedIn() {
  const router = useRouter(), [result, setResult] = useState<'busy' | 'failed' | 'tests_left'>('busy');
  useEffect(() => { let gone = false; void finishSignIn().then((r) => { if (gone) return; if (r === 'ok') router.replace('/tests'); else setResult(r); }, () => { if (!gone) setResult('failed'); }); return () => { gone = true; }; }, [router]);
  if (result === 'busy') return <StateScreen kind="loading" title="Signing you in" who="lena" />;
  if (result === 'tests_left') return <StateScreen kind="error" title="You’re in" line="But your earlier tests couldn’t move yet." who="omar"><button className="btn p big" onClick={() => location.reload()}>Try again</button></StateScreen>;
  return <StateScreen kind="error" title="That didn’t work" line="You’re not signed in. Your tests are safe." who="omar"><Link className="btn p big" href="/sign-in">Try again</Link></StateScreen>;
}
