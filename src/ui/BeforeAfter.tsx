'use client';
// Two tests of the same thing, side by side.
import type { Side } from '../data/my-tests.ts';
import { testers } from '../testers/index.ts';
import { Guy, type TesterId } from './Guy.tsx';
import { dayOf, siteName, sortResults, whatChanged } from './report-words.ts';

function Half({ side, name, className }: { side: Side; name: string; className: string }) {
  const n = side.findings.length;
  return (
    <div className={`half ${className}`}>
      <p className="font-bold">{name}, {dayOf(side.test.created_at)}</p>
      <p className="num">{n}<span>{n === 1 ? 'problem' : 'problems'}</span></p>
      <p className="text-[22px] font-bold">{sortResults(side.runs).finished.length} of {side.runs.length} finished</p>
      <div className="ppl">{side.runs.map((r) => { const ok = r.status === 'finished'; return <span key={r.tester}><Guy id={r.tester as TesterId} width={76} mood={ok ? 'calm' : 'stuck'} leg={className === 'on-blue' ? '#fff' : undefined} /><b>{testers[r.tester]!.name}</b><small>{ok ? 'Finished' : r.status === 'stuck' ? 'Stuck' : 'Stopped'}</small></span>; })}</div>
    </div>
  );
}
export function BeforeAfter({ before, after, title }: { before: Side; after: Side; title?: string }) {
  const changes = whatChanged(before, after);
  return (
    <section className="part !pt-5"><div className="w">
      <h2 className="h2 mb-7">{title ?? `${siteName(after.test)}, before and after`}</h2>
      <div className="bab"><Half side={before} name="Before" className="on-yellow" /><Half side={after} name="After" className="on-blue" />
        <div className="chgs on-ink">{changes.length ? changes.map((c) => <b key={c}>{c}</b>) : <b>No problems, both times</b>}</div></div>
      {changes[0]?.includes('not seen') && <p className="mt-4 text-lg">Not seen isn’t the same as fixed.</p>}
    </div></section>
  );
}
