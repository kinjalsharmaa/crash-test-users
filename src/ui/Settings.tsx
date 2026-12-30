'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { defaultTesters, deleteMyData, saveDefaultTesters, signOut, useMe } from '../data/account.ts';
import { useMyTests } from '../data/my-tests.ts';
import { cantShow } from './cant-show.tsx';
import { cast, Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { plural } from './report-words.ts';
import { Foot, TopBar } from './TopBar.tsx';

export function Settings() {
  const me = useMe(), router = useRouter(), { tests, state } = useMyTests(me.state === 'loading' ? undefined : me.user?.id ?? null);
  const [who, setWho] = useState<string[]>(['lena']), [saved, setSaved] = useState('');
  const [step, setStep] = useState<'calm' | 'asking' | 'busy' | 'gone'>('calm'), [problem, setProblem] = useState('');
  const keep = useRef<HTMLButtonElement>(null), ask = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (me.user) void defaultTesters().then((t) => t && setWho(t)); }, [me.user?.id]);
  useEffect(() => { if (step === 'asking') keep.current?.focus(); }, [step]);
  if (state === 'no_setup' || state === 'old_setup') return cantShow(state, false);

  const swap = async (id: TesterId) => {
    const next = who.includes(id) ? who.filter((w) => w !== id) : [...who, id];
    if (!next.length) return setSaved('Keep at least one.');
    setWho(next); setSaved('');
    try { await saveDefaultTesters(next); setSaved('Saved'); } catch { setWho(who); setSaved('Couldn’t save. Try again.'); }
  };
  const wipe = async () => { setStep('busy'); setProblem(''); const p = await deleteMyData(); if (p) { setProblem(p); setStep('asking'); } else { setWho(['lena']); setSaved(''); setStep('gone'); } };
  const name = me.user?.user_metadata?.full_name || me.user?.user_metadata?.user_name;
  return (
    <><TopBar current="settings" /><main className="grow">
      <section className="part"><div className="w"><h1 className="h1 mb-14">Settings</h1>
        <div className="st2"><h2 className="h2">Profile</h2>
          {me.state === 'member' ? <div className="text-xl"><dl>{name && <><dt className="lb">Name</dt><dd className="mb-6 break-words">{name}</dd></>}<dt className="lb">Email</dt><dd className="mb-6 break-words">{me.user?.email || 'Not shared by GitHub'}</dd></dl>
            <div className="flex flex-wrap items-center justify-between gap-4 text-[17px]"><span>From your GitHub account</span><button className="lnk text-blue" onClick={() => void signOut().then(() => router.push('/'))}>Sign out</button></div></div>
            : <div><p className="mb-5 text-xl">{me.state === 'guest' ? 'You’re a guest. Your tests are only saved in this browser.' : me.state === 'nobody' ? 'You’re not signed in.' : ''}</p>{me.state !== 'loading' && <Link className="btn p" href="/sign-in">Sign in</Link>}</div>}
        </div></div></section>
      <section className="part on-yellow"><div className="w st2"><div><h2 className="h2">Default testers</h2><p className="mt-3 min-h-7 text-lg font-bold" role="status">{saved}</p></div>
        <div className="pick" role="group" aria-label="Default testers">{cast.map((p) => { const on = who.includes(p.id); return <button key={p.id} role="checkbox" aria-checked={on} onClick={() => void swap(p.id)}><Guy id={p.id} width={118} mood={on ? 'calm' : 'unsure'} /><span><span className="box">{on && <Icon name="tick" />}</span>{p.name}</span></button>; })}</div></div></section>
      <section className="part on-ink"><div className="w st2"><h2 className="h2">Delete my data</h2>
        <div>{step === 'gone' ? <p role="status" className="text-[22px] font-extrabold">Your data is deleted.</p> : me.state === 'nobody' ? <p className="text-xl">There’s nothing saved here.</p> : <>
          <p className="mb-5 text-xl">Removes your tests, reports, links{me.state === 'member' ? ' and account' : ''}. You can’t undo it.</p>
          {step === 'calm' ? <button ref={ask} className="btn" disabled={me.state === 'loading'} onClick={() => setStep('asking')}>Delete my data</button>
            : <div className="border-4 border-yellow p-5" role="group" aria-label="Confirm"><p className="mb-4 text-[22px] font-extrabold">{tests?.length ? `Delete ${tests.length === 100 ? 'all your tests' : plural(tests.length, 'test')}${me.state === 'member' ? ' and your account' : ''}?` : 'Delete everything?'}</p>
              <div className="flex flex-wrap gap-3"><button ref={keep} className="btn p" disabled={step === 'busy'} onClick={() => { setProblem(''); setStep('calm'); setTimeout(() => ask.current?.focus()); }}>Keep my data</button><button className="btn" disabled={step === 'busy'} onClick={() => void wipe()}>{step === 'busy' ? 'Deleting…' : 'Yes, delete it all'}</button></div>
              {problem && <p className="err" role="alert"><Icon name="cross" />{problem}</p>}</div>}</>}
        </div></div></section>
    </main><Foot /></>
  );
}
