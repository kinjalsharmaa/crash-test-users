'use client';
// Watch the testers. You follow one at a time, because each of them has their own page open.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { hasEnded, screenshotPath, type RunRow } from '../data/types.ts';
import { useScreenshot, type LiveTest } from '../data/use-live-test.ts';
import { testers } from '../testers/index.ts';
import { endingTitle, isComplete } from './endings.ts';
import { cast, Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { Cursor, StuckMark } from './marks.tsx';
import { clock, headline, plural, secondsOf, sortResults } from './report-words.ts';

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** Seconds on the clock. It stands still while paused. */
function useClock(run: RunRow) {
  const [now, setNow] = useState(() => Date.now());
  const moving = run.status === 'running';
  useEffect(() => { if (!moving) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, [moving]);
  return secondsOf(run, now);
}

export function LiveScreen({ data, offline, ask }: { data: LiveTest; offline: boolean; ask: (w: 'run' | 'pause' | 'stop') => Promise<boolean> }) {
  const { test, runs, findings, recorded } = data;
  const order = cast.flatMap((p) => runs.filter((r) => r.tester === p.id));
  const [following, setFollowing] = useState(() => (runs.find((r) => r.status === 'running' || r.status === 'paused') ?? runs[0]!).id);
  const [chose, setChose] = useState(false);                    // true once you pick a tester yourself
  const run = runs.find((r) => r.id === following)!, tester = testers[run.tester]!, id = run.tester as TesterId;
  const steps = data.steps.filter((s) => s.run_id === run.id);
  const done = hasEnded(run.status), ended = runs.every((r) => hasEnded(r.status)), ready = test.report === 'ready';
  const [back, setBack] = useState<number | null>(null);        // the step you are looking back at, or null for "now"
  const [thoughtsOn, setThoughtsOn] = useState(true);
  const [card, setCard] = useState<'stop' | 'end' | null>(ended ? 'end' : null);
  const [now, setNow] = useState(run.looking_at || 1);          // number of the screenshot on show
  const [read, setRead] = useState(0);                          // the newest step whose thought has had its time
  const still = useReducedMotion(), seconds = useClock(run), cardTitle = useRef<HTMLHeadingElement>(null);

  const follow = (next: RunRow, step: number | null = null) => { setFollowing(next.id); setNow(next.looking_at || 1); setRead(0); setBack(step); };
  const pick = (next: RunRow, step: number | null = null) => { setChose(true); setCard(null); follow(next, step); };
  // Nobody picked? Then move on to someone who is still busy, a few seconds after this tester ends.
  const busy = done && !chose ? runs.find((r) => r.status === 'running' && r.looking_at > 0) : undefined;
  useEffect(() => { if (!busy) return; const t = setTimeout(() => follow(busy), 4000); return () => clearTimeout(t); }, [busy?.id]);

  // Let people read the thought before the page changes under it
  useEffect(() => { const t = setTimeout(() => setNow(run.looking_at || 1), 2500); return () => clearTimeout(t); }, [run.id, run.looking_at]);
  useEffect(() => { if (ended) setCard('end'); }, [ended]);
  useEffect(() => { if (card) cardTitle.current?.focus({ preventScroll: true }); }, [card]);

  const last = steps.at(-1);
  const readMs = Math.max(4000, (last?.thought.length ?? 0) * 70); // long thoughts stay up longer
  useEffect(() => { if (!last) return; const t = setTimeout(() => setRead(last.n), readMs); return () => clearTimeout(t); }, [run.id, last?.n, readMs]);

  const step = back ? steps.find((s) => s.n === back) : last;
  const shown = back ?? Math.max(now, last?.n ?? 1); // never older than the thought beside it
  const seen = run.looking_at > 0 || steps.length > 0;
  const loaded = useScreenshot(seen && !test.pictures_deleted_at ? screenshotPath(test.id, run.id, shown) : null);
  const picture = seen && loaded?.path.includes(run.id) ? loaded : null; // never someone else's page
  const width = tester.screen.width / tester.screen.textScale, height = tester.screen.height / tester.screen.textScale, tall = height > width;
  const spot = [...steps].reverse().find((s) => s.x !== null && s.n <= (step?.n ?? 0));
  const x = spot ? (spot.x! / width) * 100 : 50, y = spot ? (spot.y! / height) * 100 : 50;

  /** What the list beside a tester shows: hard moments while they work, their problems once they are done. */
  const about = (r: RunRow) => {
    const mine = r.id === run.id, s = data.steps.filter((q) => q.run_id === r.id), at = mine && back ? s.find((q) => q.n === back) : s.at(-1), over = hasEnded(r.status);
    const problems = over ? data.problems.filter((p) => p.run_id === r.id) : [];
    const doing = r.status === 'waiting' ? 'Waiting for a turn' : over ? endingTitle(r, testers[r.tester]!.name).replace(`${testers[r.tester]!.name} `, '') : r.status === 'paused' ? 'Paused' : at && r.looking_at === at.n ? at.did : r.looking_at > 1 ? 'Thinking' : 'Looking at the page';
    return {
      s: at, doing, cut: over && !isComplete(r) && !(mine && back), mood: at?.mood ?? 'calm', stuck: at?.mood === 'stuck' || (r.status === 'stuck' && !(mine && back)),
      spots: problems.length
        ? problems.map((p, i) => ({ key: `p${p.id}`, n: i + 1, at: p.steps[0]!, text: p.title, hard: p.seriousness === 'serious', more: capital(p.seriousness) }))
        : s.filter((q) => q.mood !== 'calm').map((q) => ({ key: `s${q.id}`, n: q.n, at: q.n, text: q.thought, hard: q.mood === 'stuck', more: capital(q.mood) })),
    };
  };
  const me = about(run), { stuck } = me;
  const tricky = data.steps.filter((s) => s.mood !== 'calm').length;
  const count = ended ? (ready ? plural(findings.length, 'problem') : 'Writing the report') : plural(tricky, 'tricky moment');
  const scale = done ? Math.max(steps.length, 1) : Math.max(steps.length + 1, 12);
  const look = (n: number) => { setCard(null); setBack(!done && n >= steps.length ? null : Math.min(Math.max(1, n), Math.max(1, steps.length))); };
  const open = runs.filter((r) => !hasEnded(r.status)), wants = (w: string) => open.some((r) => r.wanted === w);
  const pausing = wants('pause') && open.some((r) => r.status === 'running'), resuming = !wants('pause') && open.some((r) => r.status === 'paused');
  const { counted, cutShort: cut } = sortResults(runs), cutShort = cut.length, noAI = cut.find((r) => r.reason === 'ai_limit') ?? (counted.length ? undefined : cut.find((r) => r.reason === 'ai_error'));

  return (
    <main className="live">
      <h1 className="sr-only">Live test</h1>
      <header className="live-head">
        <Link href="/" className="h text-[19px] !text-ink no-underline lg:text-[22px]">Crash Test Users</Link>
        <span className="mr-auto hidden truncate lg:block">{test.kind === 'site' ? new URL(test.link).host : 'Palm Cinema'}: <b>{test.task}</b></span>
        {recorded || test.kind === 'demo' ? <b className="ml-auto whitespace-nowrap bg-yellow px-2.5 py-1 lg:ml-0">{!recorded ? 'Scripted demo' : test.kind === 'demo' ? 'Scripted recording' : 'Recorded test'}</b> : <span className="ml-auto lg:ml-0">{runs.length === 1 ? 'AI tester' : 'AI testers'}</span>}
      </header>

      <section className={`stage ${tall ? 'tall' : ''}`} aria-label={`What ${tester.name} sees`}>
        <div className="screen" style={{ aspectRatio: `${width} / ${height}` }}>
          {picture ? <img src={picture.url} alt={`${tester.name}’s page at step ${shown}`} className="h-full w-full" />
            : <div className="grid h-full place-content-center justify-items-center gap-3 text-center text-2xl font-bold" role="status"><Guy id={id} width={120} mood={me.cut ? 'stuck' : 'calm'} />{seen ? 'Loading the screenshot' : done ? endingTitle(run, tester.name) : `${tester.name} is waiting for a turn`}{!seen && done && run.message && <p className="max-w-[24em] text-lg font-semibold">{run.message}</p>}</div>}
          {spot && picture && (
            <motion.div key={`cursor-${run.id}`} className="absolute h-0 w-0" style={{ zIndex: 3 }} initial={false} animate={{ left: `${x}%`, top: `${y}%` }} transition={still ? { duration: 0 } : { duration: 0.7, ease: [0.3, 1.2, 0.5, 1] }}>
              {stuck && <StuckMark name={tester.name} flip={x > (tall ? 50 : 75)} low={y < 14} />}<div className="absolute"><Cursor id={id} name={tester.name} flip={x > (tall ? 60 : 90)} /></div>
            </motion.div>
          )}
          <AnimatePresence key={`thought-${run.id}`}>
            {thoughtsOn && step && picture && (back || read < step.n || run.status === 'paused') && (
              <motion.p key={step.id} className="bub absolute hidden w-[270px] text-base min-[861px]:block" aria-hidden="true"
                style={{ zIndex: 4, ...(x < 55 ? { left: `calc(${x}% + 96px)` } : { right: `calc(${100 - x}% + 34px)` }), ...(y > 60 ? { bottom: `calc(${100 - y}% + 26px)` } : { top: `calc(${y}% + 52px)` }) }}
                initial={still ? false : { opacity: 0, x: -7, y: 9, rotate: -3, scale: 1.15 }} animate={{ opacity: 1, x: 0, y: 0, rotate: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : 0.22 }}>{step.thought}</motion.p>
            )}
          </AnimatePresence>
        </div>
        {offline && <p className="absolute left-3 top-3 z-10 bg-ink px-3 py-1.5 font-bold text-white" role="status">You’re offline. Reconnecting…</p>}
        {card === 'stop' && !ended && (
          <div className="end"><h2 ref={cardTitle} tabIndex={-1}>Stop the test?</h2><p>What’s saved stays here.</p>
            <div className="acts"><button onClick={() => { void ask('stop').then((ok) => ok && setCard(null)); }}>Stop it</button><button onClick={() => setCard(null)}>Keep watching</button></div></div>
        )}
        {card === 'end' && ended && (
          <div className="end"><h2 ref={cardTitle} tabIndex={-1}>{runs.length === 1 ? endingTitle(run, tester.name) : headline(runs)}</h2>
            {ready
              ? <p className="max-w-[34em] text-[19px]">{counted.length > 0 && `${count} found.`}{runs.length > 1 && noAI && ` ${noAI.message}`}{runs.length === 1 && run.reason !== 'user_stopped' && run.message && ` ${run.message}`}{cutShort > 0 && ` ${runs.length === 1 ? 'This doesn’t' : `${plural(cutShort, 'visit')} cut short, so ${cutShort === 1 ? 'it doesn’t' : 'they don’t'}`} count as a result.`}{test.kind === 'demo' && ' Scripted demo, not a real result.'}</p>
              : <><p role="status">Writing the report</p><div className="load !w-[300px]" /></>}
            <div className="acts">{ready && <Link href={`/test/${test.id}/report`}>See the report</Link>}{noAI && !counted.length && <Link href="/test/sample">Watch the sample</Link>}<button onClick={() => { setCard(null); setBack(steps.length || null); }}>Look around</button><Link href="/new">New test</Link></div></div>
        )}
      </section>

      <aside className="side on-yellow" aria-label="Testers">
        {order.map((r) => {
          const a = r.id === run.id ? me : about(r), p = testers[r.tester]!, main = r.id === run.id;
          return (
            <div key={r.id} className={`row ${main ? 'main' : ''} ${runs.length === 1 ? 'alone' : ''}`}>
              <Guy id={r.tester as TesterId} width={92} mood={a.stuck || a.cut ? 'stuck' : a.mood} style={a.stuck ? { transform: 'rotate(-7deg)' } : r.status === 'waiting' ? { opacity: 0.55 } : undefined} />
              <div className="min-w-0">
                <button className="who" aria-pressed={main} onClick={() => pick(r)}>{p.name}<span>, {p.age}</span></button>
                <p className="flex flex-wrap items-center gap-x-1.5 leading-tight">{main && back ? `Step ${back}` : capital(a.doing)} {r.status !== 'waiting' && !a.cut && <em className={a.stuck ? 'm-stuck' : ''}><Icon name={a.stuck ? 'stuck' : a.mood} size={16} />{a.stuck ? 'Stuck' : capital(a.mood)}</em>}</p>
                {main && thoughtsOn && a.s && <p className="bub mt-2 text-base min-[861px]:hidden" aria-hidden="true">{a.s.thought}</p>}
                <ul>{(main ? a.spots : a.spots.slice(-2)).map((s) => <li key={s.key}><button className="spot" onClick={() => pick(r, s.at)}><span className={`no ${s.hard ? 'hard' : ''}`}>{s.n}</span><span><span className="sr-only">{s.more}, step {s.at}: </span>{s.text}</span></button></li>)}</ul>
              </div>
            </div>
          );
        })}
      </aside>

      <section className="band on-blue" aria-label="Controls">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="h min-w-[108px] text-[46px] tabular-nums lg:min-w-[176px] lg:text-[82px]" role="timer">{clock(seconds)}</span>
          <h2 className="h mr-auto text-[24px] lg:text-[38px]">{ended && ready && !counted.length ? 'No result' : count}</h2>
          <div className="ctl">
            {!ended && <button className="pp" onClick={() => void ask(wants('pause') ? 'run' : 'pause')} disabled={wants('stop')}><Icon name={wants('pause') ? 'play' : 'pause'} size={16} />{pausing ? 'Pausing…' : resuming ? 'Starting…' : wants('pause') ? 'Play' : 'Pause'}</button>}
            {back !== null && !done && <button onClick={() => setBack(null)}>{recorded ? 'Back to now' : 'Back to live'}</button>}
            <button onClick={() => setThoughtsOn(!thoughtsOn)}>{thoughtsOn ? 'Hide' : 'Show'} thoughts</button>
            {!ended && recorded && <button onClick={() => void ask('stop')}>Skip to the end</button>}
            {!ended && !recorded && <button onClick={() => setCard('stop')} disabled={wants('stop')}><Icon name="stop" size={14} />{wants('stop') ? 'Stopping…' : 'Stop'}</button>}
            {ended && card === null && <button onClick={() => { setBack(null); setCard('end'); }}>Done</button>}
          </div>
        </div>
        {steps.length > 0 && (
          <div className="trk">
            <input type="range" aria-label={`Look back through ${tester.name}’s steps`} min={1} max={steps.length} step={1} value={back ?? steps.length} onChange={(e) => look(Number(e.target.value))} aria-valuetext={`Step ${step?.n ?? 1} of ${steps.length}: ${step?.thought ?? ''}`} style={{ width: `${(steps.length / scale) * 100}%` }} />
            <div className="bar w-full bg-white" /><motion.div className="bar bg-yellow" initial={false} animate={{ width: `${((back ?? steps.length) / scale) * 100}%` }} transition={{ duration: still ? 0 : 0.4 }} />
            {me.spots.map((s) => <button key={s.key} style={{ left: `${(s.at / scale) * 100}%` }} onClick={() => look(s.at)} aria-label={`${s.n}. ${s.more}, step ${s.at}: ${s.text}`}><span className={`no ${s.hard ? 'hard' : ''}`}>{s.n}</span></button>)}
          </div>
        )}
      </section>
      <p className="sr-only" aria-live="polite">{!back && last ? `${tester.name}: ${last.thought}` : ''}</p>
    </main>
  );
}
