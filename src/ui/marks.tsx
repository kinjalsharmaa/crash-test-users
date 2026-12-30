// Things drawn on top of the website: cursors, name tags and the "stuck" burst.
import { shapes, type TesterId } from './Guy.tsx';

export const Shape = ({ id, size = 14 }: { id: TesterId; size?: number }) => (
  <svg className={`c-${id}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true"><path d={shapes[id]} style={{ fill: 'var(--f)' }} stroke="#0F1A4A" strokeWidth="1.5" /></svg>
);

/** Rosa and Omar touch (a ring), Aarav uses a keyboard (a frame), Mei and Lena point. */
export function Cursor({ id, name, flip = false }: { id: TesterId; name: string; flip?: boolean }) {
  const kind = id === 'rosa' || id === 'omar' ? 'touch' : id === 'aarav' ? 'keys' : 'mouse';
  return (
    <div className={`c-${id}`}>
      {kind === 'touch' && <svg width="44" height="44" viewBox="-22 -22 44 44" style={{ position: 'absolute', left: -22, top: -22 }} aria-hidden="true"><circle r="17" fill="var(--c)" fillOpacity=".35" stroke="#0F1A4A" strokeWidth="7" /><circle r="17" fill="none" stroke="var(--c)" strokeWidth="3" /><circle r="5" fill="var(--c)" /></svg>}
      {kind === 'keys' && <svg width="64" height="48" viewBox="-32 -24 64 48" style={{ position: 'absolute', left: -32, top: -24 }} aria-hidden="true"><path d="M-28-10V-20H-16M16-20H28V-10M28 10V20H16M-16 20H-28V10" fill="none" stroke="#fff" strokeWidth="8" /><path d="M-28-10V-20H-16M16-20H28V-10M28 10V20H16M-16 20H-28V10" fill="none" stroke="var(--c)" strokeWidth="4" /></svg>}
      {kind === 'mouse' && <svg width="28" height="34" viewBox="0 0 28 34" style={{ position: 'absolute', left: -3, top: -2 }} aria-hidden="true"><path d="M3 2v25l7-6 4 10 5-2-4-10h9z" fill="var(--c)" stroke="var(--edge, #0F1A4A)" strokeWidth="2.5" strokeLinejoin="round" /></svg>}
      <div className="tag" style={{ position: 'absolute', top: 20, ...(flip ? { right: 8 } : { left: 22 }) }}><Shape id={id} />{name}</div>
    </div>
  );
}

export const Burst = () => (
    <svg width="136" height="136" viewBox="-68 -68 136 136" style={{ position: 'absolute', left: -68, top: -68, maxWidth: 'none' }} aria-hidden="true">
      <path fillRule="evenodd" fill="#FFD12E" stroke="#0F1A4A" strokeWidth="3" d="M0-62L12-46L31-54L34-34L54-31L46-12L62 0L46 12L54 31L34 34L31 54L12 46L0 62L-12 46L-31 54L-34 34L-54 31L-46 12L-62 0L-46-12L-54-31L-34-34L-31-54L-12-46zM0-34A34 34 0 1 0 0 34A34 34 0 1 0 0-34z" />
      <circle cx="3" cy="3" r="41" fill="none" stroke="#1B45C4" strokeWidth="6" />
    </svg>
);
export const Ring = () => <svg width="104" height="104" viewBox="-52 -52 104 104" style={{ position: 'absolute', left: -52, top: -52, maxWidth: 'none' }} aria-hidden="true"><circle r="38" fill="none" stroke="#0F1A4A" strokeWidth="16" /><circle r="38" fill="none" stroke="#FFD12E" strokeWidth="9" /></svg>;

export const StuckMark = ({ name, flip = false, low = false }: { name: string; flip?: boolean; low?: boolean }) => (
  <>
    <Burst />
    <b style={{ position: 'absolute', ...(flip ? { right: 36 } : { left: 36 }), top: low ? 48 : -72, background: '#0F1A4A', color: '#fff', padding: '1px 10px', fontSize: 18, lineHeight: '25px', fontWeight: 800, whiteSpace: 'nowrap', transform: 'rotate(-3deg)' }}>{name} is stuck</b>
  </>
);
