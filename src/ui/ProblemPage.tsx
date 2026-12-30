'use client';
// One problem: the proof first, then the suggested fix, then why it matters.
import { useState } from 'react';
import Link from 'next/link';
import type { LiveTest } from '../data/use-live-test.ts';
import { testers } from '../testers/index.ts';
import { Crop } from './Crop.tsx';
import { Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { BackToReport, ReportFrame } from './ReportFrame.tsx';
import { clock, proofsOf } from './report-words.ts';
import { Severity } from './Severity.tsx';
import { Sketch } from './Sketch.tsx';
import { wcag } from './wcag.ts';

export const ProblemPage = ({ id, place }: { id: string; place: number }) => <ReportFrame id={id}>{(data) => <Problem data={data} place={place} />}</ReportFrame>;

function Problem({ data, place }: { data: LiveTest; place: number }) {
  const { test } = data, finding = data.findings.find((f) => f.place === place), proofs = finding ? proofsOf(finding, data) : [];
  const all = proofs.flatMap((proof) => proof.steps.map((step) => ({ proof, step })));
  const [key, setKey] = useState(proofs[0]?.lead.id), [code, setCode] = useState(false), [copied, setCopied] = useState('');
  if (!finding || !all.length) return <section className="part"><div className="w"><BackToReport id={test.id} /><h1 className="h1">No problem here</h1></div></section>;
  const { proof, step } = all.find((a) => a.step.id === key) ?? all[0]!, tester = testers[proof.run.tester]!;
  const stopped = proof.run.status === 'stuck' && step.n === Math.max(...data.steps.filter((s) => s.run_id === proof.run.id).map((s) => s.n));
  const text = code && finding.after ? finding.after : finding.fix ?? '';
  const copy = () => navigator.clipboard.writeText(text).then(() => setCopied('Copied'), () => setCopied('Couldn’t copy'));
  return (
    <>
      <section className="part"><div className="w">
        <BackToReport id={test.id} />
        <div className="two items-end">
          <h1 className="h1 break-words">{finding.title}</h1>
          <div className="text-xl"><Severity level={finding.seriousness} /><p className="mt-3">{proof.name} {stopped ? 'got stuck here' : 'was here'} at {clock(Number(step.seconds))}.</p><p className="mt-1 text-[17px]">{proof.name} {step.did}.{!step.page_changed && ' Nothing changed.'}</p></div>
        </div>
        <div className="seg mt-8" role="group" aria-label="The steps that prove it">{all.map((a) => <button key={a.step.id} aria-pressed={a.step.id === step.id} onClick={() => setKey(a.step.id)}>{a.proof.name}, step {a.step.n}</button>)}</div>
        <div className="mt-5"><Crop key={proof.run.id} testId={test.id} gone={!!test.pictures_deleted_at} proof={proof} step={step} zoom={1.5} height={462} hard={finding.seriousness === 'serious'} /></div>
        <p className="mt-4 font-bold"><Link href={`/test/${test.id}/replay?tester=${proof.run.tester}&step=${step.n}`}>Open this step in the replay</Link></p>
      </div></section>

      <section className="part on-yellow"><div className="w quote">
        <Guy id={proof.run.tester as TesterId} width={250} head mood={step.mood} />
        <div aria-live="polite"><blockquote>“{step.thought}”</blockquote><p className="mt-4 text-xl">{tester.name}, {tester.age}{test.kind === 'demo' && '. Scripted'}</p></div>
      </div></section>

      {finding.fix && <section className="part"><div className="w two">
        <div><h2 className="h2">Before and after</h2><p className="mb-5 mt-2.5 text-xl">{finding.before ? 'A sketch, not your real page. Drag to compare.' : 'There’s no sketch for this one.'}</p>
          {finding.before && finding.after && <Sketch before={finding.before} after={finding.after} />}</div>
        <div><h2 className="h2">How to fix it</h2><p className="mb-5 mt-2.5 text-xl">{test.kind === 'demo' ? 'A suggestion, written by hand for this demo.' : 'An AI suggestion. Check it first.'}</p>
          {finding.after && <div className="seg mb-4" role="group" aria-label="Show the fix as">{[false, true].map((c) => <button key={String(c)} aria-pressed={code === c} onClick={() => { setCode(c); setCopied(''); }}>{c ? 'Sketch code' : 'Words'}</button>)}</div>}
          {code && finding.after ? <pre tabIndex={0} aria-label="Sketch code"><code>{finding.after}</code></pre> : <div className="fix">{finding.fix}</div>}
          <button className="btn p mt-3.5" onClick={() => void copy()}><Icon name="copy" /><span role="status">{copied || (code ? 'Copy the code' : 'Copy the words')}</span></button></div>
      </div></section>}

      <section className="part on-blue"><div className="w two">
        <h2 className="h2">Why it matters</h2>
        <div className="text-xl"><p className="text-[28px] font-bold leading-tight">{finding.why}</p>
          {finding.guidelines.length > 0 && <p className="mt-5"><b>{test.kind === 'demo' ? 'Guidelines (WCAG 2.2)' : 'Guidelines that may apply (WCAG 2.2)'}</b>{finding.guidelines.map((g) => <span key={g} className="block">{g} {wcag[g as keyof typeof wcag]}</span>)}</p>}</div>
      </div></section>
    </>
  );
}
