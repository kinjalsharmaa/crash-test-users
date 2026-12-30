'use client';
// The report: who finished, what went wrong (worst first), how each tester did, and the automatic check.
import Link from 'next/link';
import { limits } from '../config/limits.ts';
import type { LiveTest } from '../data/use-live-test.ts';
import { testers } from '../testers/index.ts';
import { useSide } from '../data/my-tests.ts';
import { BeforeAfter } from './BeforeAfter.tsx';
import { Crop } from './Crop.tsx';
import { DemoButton } from './DemoButton.tsx';
import { endingTitle, isComplete } from './endings.ts';
import { Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { ReportFrame } from './ReportFrame.tsx';
import { changedNothing, clock, dayOf, headline, list, plural, proofsOf, secondsOf, siteName, sortResults, spokenTime } from './report-words.ts';
import { Severity } from './Severity.tsx';
import { ShareButton } from './Share.tsx';
import { againKey } from './StartBox.tsx';

export const Report = ({ id }: { id: string }) => <ReportFrame id={id}>{(data) => <Pages data={data} />}</ReportFrame>;

function Pages({ data }: { data: LiveTest }) {
  const { test, runs, findings, checks } = data, home = `/test/${test.id}`;
  const { counted, finished, stuck, stopped, cutShort } = sortResults(runs), others = [...stuck, ...stopped];
  const problems = findings.map((f) => ({ ...f, proofs: proofsOf(f, data) })).filter((f) => f.proofs.length > 0); // no proof, no problem
  const big = problems.filter((p) => p.seriousness === 'serious').slice(0, 2), rest = problems.filter((p) => !big.includes(p));
  const who = (p: (typeof problems)[number]) => list([...new Set(p.proofs.map((q) => q.name))]);
  const checked = runs.some((r) => r.looking_at > 0) && !runs.some((r) => r.reason === 'user_stopped');
  const cost = runs.reduce((sum, r) => sum + Number(r.cost_usd), Number(test.report_cost_usd ?? 0));
  const before = useSide(test.compared_with);
  const guys = (rs: typeof runs, sad: boolean) => rs.map((r, i) => <Guy key={r.id} id={r.tester as TesterId} width={150} mood={sad ? 'stuck' : 'calm'} leg={sad ? '#FFD12E' : '#fff'} style={sad ? { transform: `rotate(${i % 2 ? 5 : -6}deg)` } : undefined} />);
  return (
    <>
      <section className="part on-blue !pb-0"><div className="w">
        <p className="mb-4 text-lg font-semibold">{siteName(test)}, {dayOf(test.created_at)}. {test.task}.{test.kind === 'demo' && <b> Scripted demo, not a real result.</b>}</p>
        <h1 className="say">{headline(runs)}</h1>
        {cutShort.length > 0 && <p className="mt-4 text-xl font-semibold">{list(cutShort.map((r) => testers[r.tester]!.name))} {cutShort.length === 1 ? 'was cut short, so that visit doesn’t' : 'were cut short, so those visits don’t'} count.</p>}
        <div className="mt-8 flex flex-wrap gap-3">
          <Link className="btn p" href={`${home}/replay`}><Icon name="play" />Replay the visits</Link>
          {data.mine && (test.kind === 'demo' ? <DemoButton className="btn">Run the demo again</DemoButton> : <Link className="btn" href="/new" onClick={() => sessionStorage.setItem(againKey, JSON.stringify({ link: test.link, task: test.task, who: runs.map((r) => r.tester) }))}><Icon name="again" />Test again</Link>)}
          {data.mine && <ShareButton testId={test.id} />}
        </div>
        {finished.length + others.length > 0 ? <div className="lineup">
          {finished.length > 0 && <div className="up" style={{ flexGrow: finished.length }}>{guys(finished, false)}<b>{finished.length} finished</b></div>}
          {others.length > 0 && <div className="dn" style={{ flexGrow: others.length }}>{guys(others, true)}<b>{others.length} {stopped.length ? 'didn’t finish' : 'got stuck'}</b></div>}
        </div> : <div className="h-14" />}
      </div></section>

      <section className="part"><div className="w">
        <h2 className="h2 mb-8">{problems.length ? `${plural(problems.length, 'problem')}${problems.length > 1 ? ', worst first' : ''}` : counted.length ? 'No problems found' : 'No result yet'}</h2>
        {!problems.length && <p className="text-xl">{counted.length ? 'That doesn’t mean there are none.' : 'No tester got to finish a visit.'}</p>}
        {test.report_note && <p className="mb-6 text-lg font-semibold" role="status">{test.report_note}</p>}
        {big.map((p, i) => (
          <article key={p.id} className="ser">
            <Crop testId={test.id} gone={!!test.pictures_deleted_at} proof={p.proofs[0]!} zoom={1.3} height={322} hard />
            <div>
              <Severity level={p.seriousness} /><h3 className="h2 mt-2.5 text-blue lg:!text-[44px]">{p.title}</h3>
              <div className="my-4 flex flex-wrap items-center gap-3">{p.proofs.map((q) => <Guy key={q.problem.id} id={q.run.tester as TesterId} width={52} head mood={q.run.status === 'stuck' ? 'stuck' : 'unsure'} />)}<b className="text-xl">{who(p)}</b></div>
              {p.fix && <p className="text-2xl leading-tight">{p.fix}</p>}
              <Link className={`btn mt-5 ${i ? '' : 'p'}`} href={`${home}/problem/${p.place}`}>{p.fix ? 'See the fix' : 'See the proof'}<span className="sr-only"> for {p.title}</span></Link>
            </div>
          </article>
        ))}
        {rest.map((p) => (
          <article key={p.id} className="rest">
            <Crop testId={test.id} gone={!!test.pictures_deleted_at} proof={p.proofs[0]!} zoom={0.95} height={104} hard={false} />
            <Severity level={p.seriousness} /><div><h3 className="text-2xl font-extrabold leading-tight tracking-tight">{p.title}</h3>{who(p)}</div><p>{p.fix ?? p.why}</p>
            <Link className="btn" href={`${home}/problem/${p.place}`}>{p.fix ? 'See the fix' : 'See the proof'}<span className="sr-only"> for {p.title}</span></Link>
          </article>
        ))}
      </div></section>

      {before && <BeforeAfter before={before} after={{ test, runs, findings }} title="Before and after" />}

      <section className="part on-yellow"><div className="w">
        <h2 className="h2 mb-6">How each tester did</h2>
        {[...finished, ...others, ...cutShort].map((r) => {
          const steps = data.steps.filter((s) => s.run_id === r.id), sec = secondsOf(r), t = testers[r.tester]!, ok = r.status === 'finished', dead = changedNothing(steps);
          return (
            <div key={r.id} className="tt">
              <div className="flex items-center gap-3"><Guy id={r.tester as TesterId} width={56} head mood={ok ? 'calm' : 'stuck'} /><span className="leading-tight"><b className="text-[22px]">{t.name}</b><br />{ok ? 'Finished' : r.status === 'stuck' ? 'Stuck' : endingTitle(r, t.name)}</span></div>
              <div className="meter" aria-hidden="true"><i className={ok ? '' : 'st'} style={{ width: `${Math.min(100, (sec / (limits.maxMs / 1000)) * 100)}%` }} /></div>
              <span className="leading-tight"><b className="text-xl">{ok ? spokenTime(sec) : r.status === 'stuck' ? `Stuck at ${clock(sec)}` : isComplete(r) ? `Stopped at ${clock(sec)}` : 'Doesn’t count'}</b><br />{plural(dead, t.mouse ? (t.screen.touch ? 'tap' : 'click') : 'key press', t.mouse ? undefined : 'key presses')} changed nothing</span>
            </div>
          );
        })}
        {data.mine && test.kind !== 'demo' && <p className="mt-5 text-lg font-semibold">AI cost: about ${cost.toFixed(cost < 0.1 ? 3 : 2)}</p>}
      </div></section>

      <section className="part"><div className="w">
        <h2 className="h2">Automatic check</h2>
        <p className="mb-7 mt-3 text-lg">By axe-core, a free tool. Not by a tester. First page only.</p>
        {checks.map((c) => <div key={c.id} className="chk"><b>{c.impact[0]!.toUpperCase() + c.impact.slice(1)}</b><div><b className="text-xl leading-tight">{c.help}</b><code>{c.example}</code></div><span>{plural(c.places, 'place')}</span><a href={c.help_url} target="_blank" rel="noreferrer">How to fix it<span className="sr-only">: {c.help} (opens a new tab)</span></a></div>)}
        {!checks.length && <p className="text-xl font-semibold">{!checked || test.report_note?.includes('automatic check') ? 'It didn’t run this time.' : 'It found nothing. A tool can’t spot everything.'}</p>}
      </div></section>
    </>
  );
}
