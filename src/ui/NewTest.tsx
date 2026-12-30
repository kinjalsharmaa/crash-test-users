'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { defaultTesters } from '../data/account.ts';
import { demoTask, startTest } from '../data/browser-db.ts';
import { practiceName } from '../data/types.ts';
import type { LinkResult } from '../safety/link-checker.ts';
import { DemoButton } from './DemoButton.tsx';
import { cast, Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { palmCinema } from './palm-cinema.html.ts';
import { plural } from './report-words.ts';
import { againKey, linkKey } from './StartBox.tsx';
import { TopBar } from './TopBar.tsx';

type Errors = { link?: string; task?: string; ok?: string; send?: string; who?: string };
const ideas = ['Find the prices', 'Find how to get in touch', 'Find the opening hours'];

export function NewTest() {
  const router = useRouter();
  const [link, setLink] = useState(''), [task, setTask] = useState(''), [ok, setOk] = useState(false);
  const [errors, setErrors] = useState<Errors>({}), [openTest, setOpenTest] = useState(''), [busy, setBusy] = useState(false);
  const [who, setWho] = useState<TesterId[]>(['lena']);
  const swap = (id: TesterId) => { setWho(who.includes(id) ? who.filter((w) => w !== id) : [...who, id]); setErrors({ ...errors, who: undefined }); };
  const whoBox = useRef<HTMLUListElement>(null);
  const linkBox = useRef<HTMLInputElement>(null), taskBox = useRef<HTMLInputElement>(null), okBox = useRef<HTMLInputElement>(null);
  const practice = link === practiceName;

  useEffect(() => {
    const again = sessionStorage.getItem(againKey); sessionStorage.removeItem(againKey);
    if (again) { const a = JSON.parse(again) as { link: string; task: string; who: TesterId[] }; setLink(a.link); setTask(a.task); setWho(a.who); }
    else void defaultTesters().then((t) => t && setWho(t as TesterId[]));
  }, []);
  useEffect(() => { const from = sessionStorage.getItem(linkKey); if (from) { setLink(from); sessionStorage.removeItem(linkKey); } }, []);
  const usePractice = () => { setLink(practiceName); setTask(demoTask); setOk(true); setErrors({}); };
  const fail = (e: Errors) => { setErrors(e); setBusy(false); (e.link ? linkBox.current : e.task ? taskBox.current : e.who ? whoBox.current?.querySelector('input') : e.ok ? okBox.current : null)?.focus(); };

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const wrong: Errors = {};
    if (!link.trim()) wrong.link = 'Paste a link first.';
    if (task.trim().length < 3) wrong.task = 'Give them something to try.';
    if (!who.length) wrong.who = 'Choose at least one tester.';
    if (!ok) wrong.ok = 'Tick the box to send in the testers.';
    if (Object.keys(wrong).length) return fail(wrong);
    setBusy(true); setErrors({}); setOpenTest('');
    let url = practiceName;
    if (!practice) {
      const checked: LinkResult | null = await fetch('/api/check-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ link }) }).then((r) => r.json()).catch(() => null);
      if (!checked) return fail({ send: 'Can’t connect. Check your internet and try again.' });
      if (!checked.ok) return fail({ link: checked.message });
      url = checked.url;
    }
    const started = await startTest(practice ? 'practice' : 'site', url, task, ok, who);
    if (started.ok) return router.push(`/test/${started.testId}`);
    setOpenTest(started.openTest ?? '');
    fail({ send: started.message });
  };
  const err = (key: keyof Errors) => errors[key] && <p className="err" id={`${key}-error`} role="alert"><Icon name="cross" />{errors[key]}</p>;

  return (
    <><TopBar current="new" />
      <main><form onSubmit={send} noValidate>
        <section className="part"><div className="w g">
          <div>
            <h1 className="h1">Start a test</h1>
            <div className="mt-9">
              <label className="lb" htmlFor="link">Website link</label>
              <input ref={linkBox} className="in" id="link" inputMode="url" autoComplete="url" maxLength={2000} placeholder="yourwebsite.com" value={link} onChange={(e) => setLink(e.target.value)} aria-invalid={!!errors.link} aria-describedby={errors.link ? 'link-error' : undefined} />
              {err('link')}
              <div className="sug"><button type="button" onClick={usePractice}>Use our practice site</button></div>
            </div>
            <div className="mt-6">
              <label className="lb" htmlFor="task">What should they try?</label>
              <input ref={taskBox} className="in" id="task" maxLength={200} placeholder="Find the prices" value={task} onChange={(e) => setTask(e.target.value)} aria-invalid={!!errors.task} aria-describedby={errors.task ? 'task-error' : undefined} />
              {err('task')}
              {!practice && <div className="sug" role="group" aria-label="Task ideas">{ideas.map((i) => <button type="button" key={i} onClick={() => setTask(i)}>{i}</button>)}</div>}
            </div>
          </div>
          <div>
            <div className="fr">
              {practice
                ? <div className="palm absolute left-0 top-0 h-[640px] w-[1040px] origin-top-left scale-[.615]" aria-hidden="true" dangerouslySetInnerHTML={{ __html: palmCinema }} />
                : <div className="absolute inset-0 grid place-content-center max-[860px]:scale-[.6]"><Guy id={who[0] ?? 'lena'} width={330} head off={5} look={link.trim() ? [-6, 1] : [-6, 6]} /></div>}
            </div>
            <p className="mt-5">{practice ? <><b>Palm Cinema</b>, made for practice</> : `${cast.find((c) => c.id === (who[0] ?? 'lena'))!.name} is ${link.trim() ? 'ready' : 'waiting for a link'}.`}</p>
          </div>
        </div></section>
        <section className="part on-yellow"><div className="w">
          <div className="flex flex-wrap items-baseline justify-between gap-5"><h2 className="h2">Who should try it?</h2><b className="text-xl" role="status">{plural(who.length, 'tester')} going in</b></div>
          <ul className="cast" ref={whoBox}>{cast.map((p) => {
            const on = who.includes(p.id);
            return <li key={p.id} className={on ? '' : 'out'}><label>
              <input type="checkbox" className="peer sr-only" checked={on} onChange={() => swap(p.id)} aria-describedby={errors.who ? 'who-error' : undefined} />
              <span className="stand"><Guy id={p.id} width={138} mood={on ? 'calm' : 'unsure'} /></span>
              <b><span className="box">{on && <Icon name="tick" />}</span>{p.name}, {p.age}</b><span className="about">{p.about}</span></label></li>;
          })}</ul>
          {err('who')}
          {who.length > 1 && <p className="mt-6 text-lg font-semibold">Free Gemini covers about one tester a day. The rest may be cut short.</p>}
        </div></section>
        <section className="part on-blue !py-11"><div className="w grid items-center gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <label className="flex min-h-12 cursor-pointer items-center gap-3.5 text-xl font-bold">
              <input ref={okBox} type="checkbox" className="peer sr-only" checked={ok} onChange={(e) => setOk(e.target.checked)} aria-invalid={!!errors.ok} aria-describedby={errors.ok ? 'ok-error' : undefined} />
              <span className="box peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-white">{ok && <Icon name="tick" />}</span>I own this website or have permission to test it
            </label>
            {err('ok')}{err('send')}{openTest && <p className="mt-2 font-bold"><Link href={`/test/${openTest}`}>Open it</Link></p>}
            <p className="mt-3 max-w-[44em]">They stop before paying and never enter real details. AI testers. They don’t replace real people.</p>
          </div>
          <div className="grid gap-3 text-center"><button className="btn p big" aria-busy={busy}>{busy ? 'Sending them in…' : 'Send in the testers'}</button></div>
        </div></section>
      </form>
      <section className="part !py-8"><div className="w flex flex-wrap items-center justify-between gap-4"><p>Just looking? The scripted demo is free and uses no AI.</p><DemoButton className="btn">Watch the scripted demo</DemoButton></div></section>
      </main></>
  );
}
