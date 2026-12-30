'use client';
// The big loading, empty and error screens. One tester, few words, one thing to do.
import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Guy, type TesterId } from './Guy.tsx';
import { TopBar } from './TopBar.tsx';

export function StateScreen({ kind, title, line, who, children }: { kind: 'loading' | 'empty' | 'error'; title: string; line?: string; who: TesterId; children?: ReactNode }) {
  const still = useReducedMotion();
  const face = <Guy id={who} width={460} head off={5} mood={kind === 'error' ? 'stuck' : 'calm'} look={kind === 'error' ? undefined : [-6, 1]} />;
  return (
    <>
      <TopBar />
      <main className={`state ${kind === 'error' ? 'on-ink' : kind === 'empty' ? 'on-yellow' : ''}`}>
        <div className="bd">
          <h1 style={kind === 'loading' ? { color: 'var(--color-blue)' } : undefined}>{title}</h1>
          {line && <p role="status">{line}</p>}
          {kind === 'loading' && <div className="load" role="progressbar" aria-label={title} />}
          {children}
        </div>
        {kind === 'loading' && !still
          ? <motion.div className="who" animate={{ y: [14, -14] }} transition={{ duration: 0.7, repeat: Infinity, repeatType: 'reverse', ease: [0.3, 0, 0.5, 1] }}>{face}</motion.div>
          : <div className="who" style={kind === 'error' ? { rotate: '-6deg' } : undefined}>{face}</div>}
      </main>
    </>
  );
}
