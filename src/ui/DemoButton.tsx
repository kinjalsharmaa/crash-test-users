'use client';
// Starts the scripted demo: a real browser and a real worker, but the thoughts are written by hand. No AI is used.
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { demoTask, startTest } from '../data/browser-db.ts';
import { practiceName } from '../data/types.ts';

const everyone = ['rosa', 'omar', 'aarav', 'lena', 'mei']; // the order they go in

export function DemoButton({ className, children }: { className?: string; children: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const go = async () => {
    setBusy(true); setProblem('');
    const r = await startTest('demo', practiceName, demoTask, true, everyone);
    if (r.ok) return router.push(`/test/${r.testId}`);
    if (r.openTest) return router.push(`/test/${r.openTest}`);
    setBusy(false); setProblem(r.message);
  };
  return <span className="relative inline-block"><button className={className} onClick={go} aria-busy={busy}>{busy ? 'Starting…' : children}</button>{problem && <span role="alert" className="absolute right-0 top-full z-20 mt-1 block w-64 border-4 border-ink bg-white p-3 text-base font-bold text-ink">{problem}</span>}</span>;
}
