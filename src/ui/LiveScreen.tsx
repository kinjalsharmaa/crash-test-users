'use client';
// Watch one tester: the real screenshot, their cursor, their thoughts, and the controls.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { hasEnded, screenshotPath } from '../data/types.ts';
import { useScreenshot, type LiveTest } from '../data/use-live-test.ts';
import { testers } from '../testers/index.ts';
import { endingTitle, isComplete } from './endings.ts';
import { cast, Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { Cursor, StuckMark } from './marks.tsx';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Seconds on the clock. It stands still while paused. */
function useClock(run: LiveTest['run']) {
  const [now, setNow] = useState(() => Date.now());
  const moving = run.status === 'running';
  useEffect(() => { if (!moving) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [moving]);
  if (!run.started_at) return 0;
  const until = run.ended_at ? Date.parse(run.ended_at) : run.paused_at ? Date.parse(run.paused_at) : now;
  return Math.max(0, (until - Date.parse(run.started_at)) / 1000 - Number(run.paused_seconds));
}

export function LiveScreen({ data, offline, ask }: { data: LiveTest; offline: boolean; ask: (w: 'run' | 'pause' | 'stop') => Promise<boolean> }) {
  const { test, run, steps, problems } = data;
  const tester = testers[run.tester]!, id = run.tester as TesterId, ended = hasEnded(run.status);
  const [back, setBack] = useState<number | null>(null);        // the step you are looking back at, or null for "now"
  const [thoughtsOn, setThoughtsOn] = useState(true);
  const [card, setCard] = useState<'stop' | 'end' | null>(ended ? 'end' : null);
  const [now, setNow] = useState(run.looking_at || 1);          // number of the screenshot on show
  const still = useReducedMotion(), seconds = useClock(run), cardTitle = useRef<HTMLHeadingElement>(null);

  // Let people read the thought before the page changes under it
  useEffect(() => { const t = setTimeout(() => setNow(run.looking_at || 1), 2500); return () => clearTimeout(t); }, [run.looking_at]);
  useEffect(() => { if (ended) setCard('end'); }, [ended]);
  useEffect(() => { if (card) cardTitle.current?.focus({ preventScroll: true }); }, [card]);

  const last = steps.at(-1);
  const readMs = Math.max(4000, (last?.thought.length ?? 0) * 70); // long thoughts stay up longer
  const [read, setRead] = useState(0);                          // the newest step whose thought has had its time
  useEffect(() => { if (!last) return; const t = setTimeout(() => setRead(last.n), readMs); return () => clearTimeout(t); }, [last?.n, readMs]);

  const step = back ? steps.find((s) => s.n === back) : last;
  const shown = back ?? Math.max(now, last?.n ?? 1); // never older than the thought beside it
  const picture = useScreenshot(screenshotPath(test.id, run.id, shown));
  const mood = step?.mood ?? 'calm', stuck = mood === 'stuck' || (!back && run.status === 'stuck');
  const width = tester.screen.width / tester.screen.textScale, height = tester.screen.height / tester.screen.textScale;
  const spot = [...steps].reverse().find((s) => s.x !== null && s.n <= (step?.n ?? 0));
  const x = spot ? (spot.x! / width) * 100 : 50, y = spot ? (spot.y! / height) * 100 : 50;

  const tricky = steps.filter((s) => s.mood !== 'calm');
  const listed = ended && problems.length > 0;
  const spots = listed
    ? problems.map((p, i) => ({ key: `p${p.id}`, n: i + 1, at: p.steps[0]!, text: p.title, hard: p.seriousness === 'serious', more: capital(p.seriousness) }))
    : tricky.map((s) => ({ key: `s${s.n}`, n: s.n, at: s.n, text: s.thought, hard: s.mood === 'stuck', more: capital(s.mood) }));
  const count = listed ? `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}` : `${tricky.length} tricky ${tricky.length === 1 ? 'moment' : 'moments'}`;
  const doing = ended ? endingTitle(run, tester.name).replace(`${tester.name} `, '') : run.status === 'paused' ? 'Paused' : last && run.looking_at === last.n ? last.did : run.looking_at > 1 ? 'Thinking' : 'Looking at the page';
  const scale = ended ? Math.max(steps.length, 1) : Math.max(steps.length + 1, 12);
  const look = (n: number) => { setCard(null); setBack(!ended && n >= steps.length ? null : Math.min(Math.max(1, n), Math.max(1, steps.length))); };
  const pausing = run.wanted === 'pause' && run.status === 'running', resuming = run.wanted === 'run' && run.status === 'paused';

  return (
    <main className="live">
      <h1 className="sr-only">Live test</h1>
      <header className="live-head">
        <Link href="/" className="h text-[19px] !text-ink no-underline lg:text-[22px]">Crash Test Users</Link>
        <span className="mr-auto hidden truncate lg:block">{test.kind === 'site' ? new URL(test.link).host : 'Palm Cinema'}: <b>{test.task}</b></span>
        {test.kind === 'demo' ? <b className="ml-auto bg-yellow px-2.5 py-1 lg:ml-0">Scripted demo</b> : <span className="ml-auto lg:ml-0">AI tester</span>}
      </header>

      <section className="stage" aria-label="What the tester sees" style={{ aspectRatio: `${tester.screen.width} / ${tester.screen.height}` }}>
        <div className="screen absolute inset-0">
          {picture ? <img src={picture.url} alt={`The page at step ${shown}`} className="h-full w-full" /> : <p className="grid h-full place-items-center text-2xl font-bold" role="status">Loading the screenshot</p>}
          {spot && picture && (
            <motion.div className="absolute h-0 w-0" style={{ zIndex: 3 }} initial={false} animate={{ left: `${x}%`, top: `${y}%` }} transition={still ? { duration: 0 } : { duration: 0.7, ease: [0.3, 1.2, 0.5, 1] }}>
              {stuck && <StuckMark name={tester.name} flip={x > 75} low={y < 14} />}<div className="absolute"><Cursor id={id} name={tester.name} flip={x > 90} /></div>
            </motion.div>
          )}
          <AnimatePresence>
            {thoughtsOn && step && picture && (back || read < step.n || run.status === 'paused') && (
              <motion.p key={step.n} className="bub absolute hidden w-[270px] text-base min-[861px]:block" aria-hidden="true"
                style={{ zIndex: 4, ...(x < 55 ? { left: `calc(${x}% + 96px)` } : { right: `calc(${100 - x}% + 34px)` }), ...(y > 60 ? { bottom: `calc(${100 - y}% + 26px)` } : { top: `calc(${y}% + 52px)` }) }}
                initial={still ? false : { opacity: 0, x: -7, y: 9, rotate: -3, scale: 1.15 }} animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : 0.22 }}>{step.thought}</motion.p>
            )}
          </AnimatePresence>
          {offline && <p className="absolute left-3 top-3 z-10 bg-ink px-3 py-1.5 font-bold text-white" role="status">You’re offline. Reconnecting…</p>}
        </div>
        {card === 'stop' && !ended && (
          <div className="end"><h2 ref={cardTitle} tabIndex={-1}>Stop the test?</h2><p>What’s saved stays here.</p>
            <div className="acts"><button onClick={() => { void ask('stop').then((ok) => ok && setCard(null)); }}>Stop it</button><button onClick={() => setCard(null)}>Keep watching</button></div></div>
        )}
        {card === 'end' && ended && (
          <div className="end"><h2 ref={cardTitle} tabIndex={-1}>{endingTitle(run, tester.name)}</h2>
            <p className="max-w-[34em] text-[19px]">{isComplete(run) ? `${count}${listed ? ' found' : ''}.` : ''} {run.reason !== 'user_stopped' && run.message}{!isComplete(run) && ' This doesn’t count as a result.'}{test.kind === 'demo' && ' Scripted demo, not a real result.'}</p>
            <div className="acts"><button onClick={() => { setCard(null); setBack(steps.length || null); }}>Look around</button><Link href="/new">New test</Link><span aria-disabled="true">Report coming soon</span></div></div>
        )}
      </section>

      <aside className="side on-yellow" aria-label="Testers">
        <div className="row main">
          <Guy id={id} width={100} mood={stuck ? 'stuck' : mood} style={stuck ? { transform: 'rotate(-7deg)' } : undefined} />
          <div className="min-w-0">
            <b className="text-xl font-extrabold">{tester.name}, {tester.age}</b>
            <p className="flex flex-wrap items-center gap-x-1.5 leading-tight">{back ? `Step ${back}` : capital(doing)} <em className={stuck ? 'm-stuck' : ''}><Icon name={stuck ? 'stuck' : mood} size={16} />{stuck ? 'Stuck' : capital(mood)}</em></p>
            {thoughtsOn && step && <p className="bub mt-2 text-base min-[861px]:hidden" aria-hidden="true">{step.thought}</p>}
            <ul className="mt-3 max-h-[300px] overflow-y-auto pr-1">{spots.map((s) => <li key={s.key}><button className="spot" onClick={() => look(s.at)}><span className={`no ${s.hard ? 'hard' : ''}`}>{s.n}</span><span><span className="sr-only">{s.more}, step {s.at}: </span>{s.text}</span></button></li>)}</ul>
          </div>
        </div>
        {[...cast].reverse().filter((p) => p.id !== id).map((p) => <div key={p.id} className="row soon"><Guy id={p.id} width={52} mood="unsure" style={{ opacity: 0.55 }} /><p><b>{p.name}, {p.age}</b><br />Coming soon</p></div>)}
      </aside>

      <section className="band on-blue" aria-label="Controls">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="h min-w-[108px] text-[46px] tabular-nums lg:min-w-[176px] lg:text-[82px]" role="timer">{clock(seconds)}</span>
          <h2 className="h mr-auto text-[24px] lg:text-[38px]">{count}</h2>
          <div className="ctl">
            {!ended && <button className="pp" onClick={() => void ask(run.wanted === 'pause' ? 'run' : 'pause')} disabled={run.wanted === 'stop'}><Icon name={run.wanted === 'pause' ? 'play' : 'pause'} size={16} />{pausing ? 'Pausing…' : resuming ? 'Starting…' : run.wanted === 'pause' ? 'Play' : 'Pause'}</button>}
            {back !== null && !ended && <button onClick={() => setBack(null)}>Back to live</button>}
            <button onClick={() => setThoughtsOn(!thoughtsOn)}>{thoughtsOn ? 'Hide' : 'Show'} thoughts</button>
            {!ended && <button onClick={() => setCard('stop')} disabled={run.wanted === 'stop'}><Icon name="stop" size={14} />{run.wanted === 'stop' ? 'Stopping…' : 'Stop'}</button>}
            {ended && card === null && <button onClick={() => { setBack(null); setCard('end'); }}>Done</button>}
          </div>
        </div>
        {steps.length > 0 && (
          <div className="trk">
            <input type="range" aria-label="Look back through the steps" min={1} max={steps.length} step={1} value={back ?? steps.length} onChange={(e) => look(Number(e.target.value))} aria-valuetext={`Step ${step?.n ?? 1} of ${steps.length}: ${step?.thought ?? ''}`} style={{ width: `${(steps.length / scale) * 100}%` }} />
            <div className="bar w-full bg-white" /><motion.div className="bar bg-yellow" initial={false} animate={{ width: `${((back ?? steps.length) / scale) * 100}%` }} transition={{ duration: still ? 0 : 0.4 }} />
            {spots.map((s) => <button key={s.key} style={{ left: `${(s.at / scale) * 100}%` }} onClick={() => look(s.at)} aria-label={`${s.n}. ${s.more}, step ${s.at}: ${s.text}`}><span className={`no ${s.hard ? 'hard' : ''}`}>{s.n}</span></button>)}
          </div>
        )}
      </section>
      <p className="sr-only" aria-live="polite">{!back && last ? `${tester.name}: ${last.thought}` : ''}</p>
    </main>
  );
}
