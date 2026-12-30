'use client';
// The before and after sketches. They come from an AI, so each sits in a locked frame:
// sandbox="" switches off scripts, forms and links, and the policy inside stops anything from loading.
import { useState } from 'react';
import { Icon } from './Icon.tsx';

const locked = (html: string) => `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>body{margin:0;min-height:100vh;display:grid;place-content:center;overflow:hidden;background:#fff;font-family:system-ui}*{box-sizing:border-box;max-width:100%}</style>${html}`;
const Frame = ({ html, title, cut }: { html: string; title: string; cut?: number }) => <iframe sandbox="" referrerPolicy="no-referrer" tabIndex={-1} title={title} srcDoc={locked(html)} style={cut === undefined ? undefined : { clipPath: `inset(0 0 0 ${cut}%)` }} />;

export function Sketch({ before, after }: { before: string; after: string }) {
  const [cut, setCut] = useState(50);
  return (
    <div className="bas">
      <Frame html={before} title="Sketch before the fix" /><Frame html={after} title="Sketch after the fix" cut={cut} />
      <div className="hnd" style={{ left: `${cut}%` }}><span><Icon name="slide" size={28} /></span></div>
      <b className="left-0">Before</b><b className="right-0">After</b>
      <input type="range" min={0} max={100} value={cut} onChange={(e) => setCut(Number(e.target.value))} aria-label="Compare before and after" aria-valuetext={`${100 - cut}% after`} />
    </div>
  );
}
