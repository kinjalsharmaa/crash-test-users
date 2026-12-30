import type { CSSProperties } from 'react';
import { DemoButton } from '../src/ui/DemoButton.tsx';
import { Guy, type Mood, type TesterId } from '../src/ui/Guy.tsx';
import { SamplePreview } from '../src/ui/SamplePreview.tsx';
import { StartBox } from '../src/ui/StartBox.tsx';

const tilt: CSSProperties = { transform: 'rotate(-7deg)' };
const sample: [TesterId, string, Mood, string, string][] = [
  ['omar', 'Omar', 'calm', 'Booked', '1 min 10 s'], ['mei', 'Mei', 'calm', 'Booked', '2 min 45 s'], ['lena', 'Lena', 'calm', 'Booked', '3 min 05 s'],
  ['aarav', 'Aarav', 'stuck', 'Stuck', 'Date picker'], ['rosa', 'Rosa', 'stuck', 'Stuck', 'Seat selection'],
];

export default function Home() {
  return (
    <main>
      <div className="hero">
        <div className="bigr"><Guy id="rosa" width={560} head off={10} look={[-4, 5]} /></div>
        <nav className="nav"><b>Crash Test Users</b><a href="#how">How it works</a><a href="#report">Sample report</a><DemoButton className="whitespace-nowrap">Watch a sample test</DemoButton></nav>
        <div className="wrap relative px-14"><div className="w">
          <h1 className="h" aria-label="See where people get stuck on your website">
            <span>See where <Guy id="omar" width={84} /></span><span>people get <Guy id="mei" width={84} mood="unsure" /></span>
            <span>stuck <Guy id="aarav" width={84} mood="stuck" style={tilt} /> on your</span><span>website <Guy id="lena" width={84} /></span>
          </h1>
          <div className="hg">
            <div className="pt-6"><p className="mb-5 text-[36px] font-extrabold leading-none tracking-[-.04em] lg:text-[46px]">Five AI testers try it. You watch.</p><StartBox /><p className="mt-5 text-base">AI testers. They don’t replace real people.</p></div>
            <SamplePreview />
          </div>
        </div></div>
      </div>
      <section id="how"><h2 className="sr-only">How it works</h2><div className="b3">
        <div>
          <svg width="230" height="191" viewBox="0 0 230 190" aria-hidden="true"><path d="M10 40H170V110H10z" fill="#FFD12E" /><path d="M50 70H220V140H50z" fill="#1B45C4" /><path d="M50 70H170V110H50z" fill="#0F1A4A" /><path d="M72 105H160" stroke="#fff" strokeWidth="10" /></svg>
          <h3 className="h">Paste a link</h3><p>And one task to try.</p>
        </div>
        <div className="on-yellow">
          <div className="flex h-[191px] items-end"><Guy id="rosa" width={118} /><Guy id="mei" width={118} mood="unsure" /><Guy id="omar" width={118} /></div>
          <h3 className="h">Watch the testers</h3><p>Hear what they think.</p>
        </div>
        <div className="on-blue">
          <svg width="230" height="191" viewBox="0 0 230 190" aria-hidden="true"><circle cx="85" cy="95" r="78" fill="#FFD12E" /><path d="M48 92L96 140L206 26" fill="none" stroke="#fff" strokeWidth="38" /><path d="M48 92L96 140L206 26" fill="none" stroke="#0F1A4A" strokeWidth="22" /></svg>
          <h3 className="h">Fix it</h3><p>Worst problem first.</p>
        </div>
      </div></section>
      <section id="report" className="on-ink part !pb-16 !pt-[72px]"><div className="w">
        <div className="flex flex-wrap items-end justify-between gap-8"><h2 className="h text-[60px] !tracking-[-.05em] lg:text-[118px]">3 booked.<br /><span className="text-yellow">2 got stuck.</span></h2><b>Sample data</b></div>
        <div className="res">{sample.map(([id, name, mood, result, detail]) => <div key={id}><Guy id={id} width={210} mood={mood} leg="#FFD12E" style={mood === 'stuck' ? tilt : undefined} /><b className="block text-xl leading-tight">{name}</b>{result}<br />{detail}</div>)}</div>
      </div></section>
    </main>
  );
}
