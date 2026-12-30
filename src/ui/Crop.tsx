'use client';
// A piece of a real saved screenshot, centred on the spot where the tester was, with a mark on it.
import { useEffect, useRef, useState } from 'react';
import { screenshotPath } from '../data/types.ts';
import { useScreenshot } from '../data/use-live-test.ts';
import { testers } from '../testers/index.ts';
import { Burst, Ring } from './marks.tsx';
import type { Proof } from './report-words.ts';

export function Crop({ testId, proof, step = proof.lead, zoom, height, hard }: { testId: string; proof: Proof; step?: Proof['lead']; zoom: number; height: number; hard: boolean }) {
  const box = useRef<HTMLDivElement>(null), [wide, setWide] = useState(0);
  const picture = useScreenshot(screenshotPath(testId, proof.run.id, step.n));
  useEffect(() => { const r = new ResizeObserver(([e]) => setWide(e!.contentRect.width)); r.observe(box.current!); return () => r.disconnect(); }, []);
  const s = testers[proof.run.tester]!.screen, w = s.width / s.textScale, h = s.height / s.textScale;
  const z = Math.max(zoom, Math.min(wide / w, 1.6)), x = step.x ?? w / 2, y = step.y ?? h / 2; // fill the box, but don't blow a phone up too much
  const place = (size: number, at: number, full: number) => (full * z <= size ? (size - full * z) / 2 : Math.min(0, Math.max(size - full * z, size / 2 - at * z)));
  const left = place(wide, x, w), top = place(height, y, h);
  return (
    <div ref={box} className="crop" style={{ height: height + 8 }}>
      {picture && wide > 0 && <>
        <img src={picture.url} alt={`${proof.name}’s page at step ${step.n}: ${step.did}`} style={{ left, top, width: w * z, height: h * z }} />
        {step.x !== null && <div style={{ left: left + x * z, top: top + y * z, scale: height < 150 ? 0.5 : 0.85 }}>{hard ? <Burst /> : <Ring />}</div>}
      </>}
    </div>
  );
}
