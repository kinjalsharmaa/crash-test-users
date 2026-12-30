'use client';
// Go back over a visit: play it again, or see the path, the clicks and the waiting on one picture.
// Everything here is drawn from saved steps. Nothing is estimated.
import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { screenshotPath, type StepRow } from '../data/types.ts';
import { useScreenshot, type LiveTest } from '../data/use-live-test.ts';
import { testers } from '../testers/index.ts';
import { endingTitle } from './endings.ts';
import { cast, Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { Cursor, StuckMark } from './marks.tsx';
import { BackToReport, ReportFrame } from './ReportFrame.tsx';
import { changedNothing, clock, isPress, plural, spokenTime, waits, withSpots } from './report-words.ts';

const views = [['replay', 'Replay', 'play'], ['path', 'Path', 'path'], ['clicks', 'Clicks', 'clicks'], ['waits', 'Waiting', 'eye']] as const;
type View = (typeof views)[number][0];
const Cross = ({ size = 34 }: { size?: number }) => <svg width={size} height={size} viewBox="0 0 34 34" aria-hidden="true"><path d="M6 6l22 22M28 6L6 28" stroke="#0F1A4A" strokeWidth="12" /><path d="M6 6l22 22M28 6L6 28" stroke="#FFD12E" strokeWidth="6" /></svg>;

export const Replay = ({ id, tester, step }: { id: string; tester?: string; step?: number }) => <ReportFrame id={id}>{(data) => <Visits data={data} from={tester} at={step} />}</ReportFrame>;

/** The step to open on: the last one on the screen where the tester did the most. */
const busiest = (steps: StepRow[]) => { const size = (v: number) => steps.filter((s) => s.view === v).length; const best = [...new Set(steps.map((s) => s.view))].sort((a, b) => size(b) - size(a))[0]; return steps.findLast((s) => s.view === best)?.n ?? 1; };

function Visits({ data, from, at }: { data: LiveTest; from?: string; at?: number }) {
  const { test } = data, stepsOf = (runId: string) => data.steps.filter((s) => s.run_id === runId);
  const runs = cast.flatMap((p) => data.runs.filter((r) => r.tester === p.id && stepsOf(r.id).length > 0));
  const [who, setWho] = useState(() => (runs.find((r) => r.tester === from) ?? runs[0])?.id);
  const run = runs.find((r) => r.id === who), steps = withSpots(run ? stepsOf(run.id) : []);
  const [n, setN] = useState(() => (at && steps.some((s) => s.n === at) ? at : busiest(steps)));
  const [view, setView] = useState<View>(at ? 'replay' : 'path'), [playing, setPlaying] = useState(false), [talk, setTalk] = useState(true);
  const still = useReducedMotion(), step = steps.find((s) => s.n === n) ?? steps[0], end = steps.at(-1)?.n ?? 1;
  const sameScreen = steps.filter((s) => s.view === step?.view);
  const picture = useScreenshot(run && step && !test.pictures_deleted_at ? screenshotPath(test.id, run.id, view === 'replay' ? step.n : sameScreen.at(-1)!.n) : null);

  // Each step stays long enough to read
  useEffect(() => { if (!playing || !step) return; const t = setTimeout(() => { if (n >= end) setPlaying(false); else setN(n + 1); }, Math.max(1800, step.thought.length * 55)); return () => clearTimeout(t); }, [playing, n, end]);

  if (!run || !step) return <section className="part"><div className="w"><BackToReport id={test.id} /><h1 className="h1">Nothing to replay</h1><p className="mt-5 text-xl">No tester got as far as a first step.</p></div></section>;
  const t = testers[run.tester]!, w = t.screen.width / t.screen.textScale, h = t.screen.height / t.screen.textScale, tall = h > w;
  const at100 = (p: { x: number; y: number }) => ({ left: `${(p.x / w) * 100}%`, top: `${(p.y / h) * 100}%` });
  const here = sameScreen.filter((s) => s.x !== null), line = `M${here.map((s) => `${s.x} ${s.y}`).join('L')}`;
  const screens = [...new Set(steps.map((s) => s.view))], places = waits(sameScreen, w * 0.07).filter((p) => p.seconds >= 1), longest = Math.max(0, ...steps.map((s) => s.waited));
  const presses = here.filter(isPress), spot = step.spot, stuck = run.status === 'stuck' && step.n === end, dead = changedNothing(steps);
  const choose = (id: string) => { const s = stepsOf(id); setPlaying(false); setWho(id); setN(view === 'replay' ? 1 : busiest(s)); };
  const play = () => { if (playing) return setPlaying(false); setView('replay'); if (n >= end || view !== 'replay') setN(1); setPlaying(true); };
  const summary = { replay: `Step ${step.n}: ${step.thought} ${t.name} ${step.did}.`, path: here.map((s) => `${s.n}: ${s.did}`).join('. '), clicks: `${presses.filter((s) => s.page_changed).length} changed something, ${presses.filter((s) => !s.page_changed).length} changed nothing.`, waits: places.map((p) => spokenTime(p.seconds)).join(', ') }[view];
  return (
    <>
      <section className="part !pb-9"><div className="w">
        <BackToReport id={test.id} /><h1 className="h1">See every move</h1>
        <div className="seg mt-8" role="group" aria-label="View">{views.map(([v, name, icon]) => <button key={v} aria-pressed={view === v} onClick={() => { setPlaying(false); setView(v); }}><Icon name={icon} />{name}</button>)}</div>
      </div></section>
      <section className="part on-yellow !pb-10 !pt-7"><div className="w">
        <div className="pk" role="group" aria-label="Choose a tester">{runs.map((r) => <button key={r.id} aria-pressed={r.id === run.id} onClick={() => choose(r.id)}>{testers[r.tester]!.name}</button>)}</div>
        <div className="flex flex-wrap items-start gap-x-10 gap-y-5">
          <div className={`mp ${tall ? 'tall' : ''}`} style={{ aspectRatio: `${w} / ${h}` }}>
            {picture ? <img src={picture.url} alt={`${t.name}’s page. ${summary}`} className={view === 'replay' ? '' : 'dim'} /> : <p className="grid h-full place-items-center text-xl font-bold" role="status">Loading the screenshot</p>}
            {picture && view === 'path' && here.length > 1 && <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 h-full w-full" aria-hidden="true"><path d={line} fill="none" stroke="#fff" strokeWidth="12" vectorEffect="non-scaling-stroke" /><path d={line} fill="none" stroke="#1B45C4" strokeWidth="6" vectorEffect="non-scaling-stroke" /></svg>}
            {picture && view === 'path' && here.map((s) => <b key={s.n} className="stop" style={at100({ x: s.x!, y: s.y! })}>{s.n}</b>)}
            {picture && view === 'clicks' && presses.map((s) => <span key={s.n} className="pt" style={at100({ x: s.x!, y: s.y! })}>{s.page_changed ? <i className="good" /> : <Cross />}</span>)}
            {picture && view === 'waits' && places.map((p, i) => { const d = Math.round(44 + Math.min(p.seconds, 90) * 0.8); return <b key={i} className="wait" style={{ ...at100(p), width: d, height: d }}>{Math.round(p.seconds)} s</b>; })}
            {picture && view === 'replay' && spot && <motion.div key={run.id} className="absolute h-0 w-0" initial={false} animate={at100(spot)} transition={{ duration: still ? 0 : 0.7, ease: [0.3, 1.2, 0.5, 1] }}>{stuck && <StuckMark name={t.name} flip={spot.x > w * (tall ? 0.5 : 0.75)} low={spot.y < h * 0.14} />}<div className="absolute"><Cursor id={run.tester as TesterId} name={t.name} flip={spot.x > w * (tall ? 0.6 : 0.88)} /></div></motion.div>}
          </div>
          <div className="flex min-w-[260px] flex-1 items-start gap-4">
            <Guy id={run.tester as TesterId} width={84} mood={view === 'replay' ? step.mood : run.status === 'finished' ? 'calm' : 'stuck'} />
            <div className="leading-snug">
              <b className="text-2xl tracking-tight">{t.name}, {t.age}</b><br /><b>{endingTitle(run, t.name)}</b><br />{plural(dead, t.mouse ? (t.screen.touch ? 'tap' : 'click') : 'key press', t.mouse ? undefined : 'key presses')} changed nothing, longest wait {spokenTime(longest)}
              {view === 'replay' && talk && <p className="bub mt-3 max-w-[420px]" aria-live={playing ? 'off' : 'polite'}>{step.thought}</p>}
              {screens.length > 1 && <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1">{screens.map((v, i) => <button key={v} className="lnk" aria-pressed={v === step.view} onClick={() => { setPlaying(false); setN(steps.find((s) => s.view === v)!.n); }}>Screen {i + 1}</button>)}</p>}
            </div>
          </div>
        </div>
      </div></section>
      <section className="part on-blue !py-6"><div className="w">
        <div className="ply">
          <button className="btn p" onClick={play}><Icon name={playing ? 'pause' : 'play'} />{playing ? 'Pause' : 'Play'}</button>
          <b className="h text-[54px] tabular-nums">{clock(Number(step.seconds))}</b>
          <div className="trk">
            <input type="range" aria-label={`${t.name}’s steps`} min={1} max={end} value={step.n} onChange={(e) => { setPlaying(false); setN(Number(e.target.value)); }} aria-valuetext={`Step ${step.n} of ${end}: ${step.thought}`} />
            <div className="bar w-full bg-white" /><div className="bar bg-yellow" style={{ width: `${(step.n / end) * 100}%` }} />
            {steps.filter((s) => s.mood !== 'calm').map((s) => <button key={s.n} style={{ left: `${(s.n / end) * 100}%` }} onClick={() => { setPlaying(false); setN(s.n); }} aria-label={`Step ${s.n}: ${s.thought}`}><span className={`no ${s.mood === 'stuck' ? 'hard' : ''}`}>{s.n}</span></button>)}
          </div>
        </div>
        <div className="mt-3 flex min-h-11 flex-wrap items-center gap-x-6 gap-y-2 font-semibold">
          {view === 'replay' && <button className="lnk" onClick={() => setTalk(!talk)}>{talk ? 'Hide' : 'Show'} thoughts</button>}
          {view === 'path' && <span>Step by step, in order.</span>}
          {view === 'clicks' && <><span className="flex items-center gap-2"><i className="good !static" />Changed something</span><span className="flex items-center gap-2"><Cross size={24} />Changed nothing</span></>}
          {view === 'waits' && <span>Bigger means a longer wait.{test.kind !== 'demo' && ' The AI’s thinking time counts too.'}</span>}
          <span>{t.name}’s own screen.</span>
        </div>
      </div></section>
    </>
  );
}
