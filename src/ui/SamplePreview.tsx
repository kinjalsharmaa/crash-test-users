'use client';
// The moving picture on the home page. It is a written example, always labelled "Sample data".
import { useEffect, useRef, useState } from 'react';
import { cast, type TesterId } from './Guy.tsx';
import { Cursor, StuckMark } from './marks.tsx';
import { palmCinema } from './palm-cinema.html.ts';

type Spot = [second: number, x: number, y: number, stuck?: boolean];
const END = 200;
const paths: Record<TesterId, { end?: number; path: Spot[] }> = {
  rosa: { path: [[0, 120, 356], [20, 120, 556], [34, 312, 378], [60, 506, 200], [90, 400, 378], [112, 724, 92], [128, 872, 301], [140, 872, 301, true]] },
  omar: { end: 70, path: [[0, 120, 356], [6, 506, 200], [12, 400, 378], [22, 764, 508], [38, 821, 269], [52, 821, 301], [60, 974, 596]] },
  mei: { end: 165, path: [[0, 160, 386], [14, 362, 88], [30, 506, 164], [48, 506, 184], [66, 400, 378], [84, 784, 92], [100, 964, 237], [118, 342, 474], [134, 617, 524], [152, 974, 596]] },
  aarav: { path: [[0, 120, 356], [16, 454, 164], [30, 298, 200], [44, 350, 200], [65, 298, 200, true], [80, 298, 236, true], [95, 298, 200, true], [110, 298, 236, true], [126, 298, 200, true], [160, 298, 236, true], [180, 298, 200, true]] },
  lena: { end: 185, path: [[0, 90, 536], [24, 372, 90], [44, 558, 236], [60, 312, 378], [78, 362, 476], [92, 332, 571], [112, 617, 524], [128, 738, 365], [138, 617, 524], [160, 784, 502], [176, 974, 596]] },
};
const thoughts: { id: TesterId; from: number; to: number; dx: number; dy: number; text: string }[] = [
  { id: 'omar', from: 22, to: 34, dx: -20, dy: -122, text: 'Too much text. Where’s the button?' },
  { id: 'mei', from: 48, to: 62, dx: 20, dy: -164, text: 'These two dates look the same to me.' },
  { id: 'aarav', from: 65, to: 80, dx: -280, dy: -30, text: 'I’m stuck in the calendar. Tab won’t take me out.' },
  { id: 'lena', from: 92, to: 108, dx: -318, dy: -46, text: 'Does ‘concession’ mean snacks?' },
  { id: 'rosa', from: 140, to: 158, dx: -100, dy: 88, text: 'I picked a seat, but nothing tells me if it worked.' },
];
const at = (id: TesterId, t: number) => paths[id].path.findLast((s) => s[0] <= t)!;

export function SamplePreview() {
  const [t, setT] = useState(40);
  const [play, setPlay] = useState(true);
  const [size, setSize] = useState({ scale: 0.765, x: 0, h: 490, w: 796 });
  const frame = useRef<HTMLDivElement>(null);

  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setPlay(false); }, []);
  useEffect(() => {
    if (!play) return;
    const timer = setInterval(() => setT((now) => (now + 0.8 >= END ? 0 : now + 0.8)), 200);
    return () => clearInterval(timer);
  }, [play]);
  useEffect(() => { // on a phone, zoom in on the calendar instead of shrinking everything
    const fit = () => {
      if (!frame.current) return; // the page is closing
      const w = frame.current.clientWidth;
      setSize(w < 500 ? { scale: 0.43, x: -262, h: 270, w } : { scale: w / 1040, x: 0, h: (w * 640) / 1040, w });
    };
    const watch = new ResizeObserver(fit); watch.observe(frame.current!); fit();
    return () => watch.disconnect();
  }, []);

  const big = size.scale < 0.5 ? 2.1 : 1.28;
  return (
    <div>
      <div className="max-w-[808px] border-[6px] border-ink bg-white shadow-[12px_12px_0_var(--color-yellow)]">
        <div ref={frame} className="relative overflow-hidden" style={{ height: size.h }} role="img" aria-label="Sample: five testers trying to book cinema tickets">
          <div aria-hidden="true" className="palm absolute left-0 top-0 h-[640px] w-[1040px]" style={{ transform: `scale(${size.scale}) translateX(${size.x}px)`, transformOrigin: '0 0' }}>
            <div className="contents" dangerouslySetInnerHTML={{ __html: palmCinema }} />
            {cast.map(({ id, name }) => {
              const [, x, y, stuck] = at(id, t), { end, path } = paths[id];
              if (end && t >= end) return null;
              const first = path.find((s) => s[3]);
              return (
                <div key={id}>
                  {stuck && first && <div className="absolute h-0 w-0" style={{ left: first[1], top: first[2], transform: 'scale(1.28)', zIndex: 2 }}><StuckMark name={name} flip={first[1] > 700} /></div>}
                  <div className="absolute h-0 w-0" style={{ left: x, top: y, zIndex: 3, transitionProperty: 'left, top', transitionDuration: stuck ? '1.3s' : '0.45s', transitionTimingFunction: 'cubic-bezier(.3,1.3,.5,1)' }}><div style={{ transform: `scale(${big})`, transformOrigin: '0 0' }}><Cursor id={id} name={name} flip={x + 125 * big > 1040} /></div></div>
                </div>
              );
            })}
            {thoughts.filter((b) => t >= b.from && t < b.to).map((b) => {
              const [, x, y] = at(b.id, t);
              return <div key={b.id} className="bub absolute" style={{ left: Math.min(big > 2 ? 600 : 730, Math.max(big > 2 ? 272 : 6, x + b.dx)), top: Math.max(4, y + b.dy), zIndex: 4, width: big > 2 ? 420 : 290, fontSize: big > 2 ? 33 : 22, fontFamily: 'var(--font-sans)' }}>{b.text}</div>;
            })}
          </div>
        </div>
      </div>
      <div className="mt-4 flex items-center justify-between"><span>Sample data</span><button className="py-2.5 font-bold underline underline-offset-4" onClick={() => setPlay(!play)}>{play ? 'Pause' : 'Play'} preview</button></div>
    </div>
  );
}
