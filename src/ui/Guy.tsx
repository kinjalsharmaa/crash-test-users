// The testers, drawn from one shape each. The face shows their mood.
import type { CSSProperties } from 'react';

export type Mood = 'calm' | 'unsure' | 'stuck';
export type TesterId = 'rosa' | 'omar' | 'mei' | 'aarav' | 'lena';
export const cast: { id: TesterId; name: string; age: number; about: string }[] = [
  { id: 'rosa', name: 'Rosa', age: 72, about: 'Tablet, large text' },
  { id: 'omar', name: 'Omar', age: 20, about: 'Phone, one hand' },
  { id: 'mei', name: 'Mei', age: 27, about: 'Laptop, dyslexia' },
  { id: 'aarav', name: 'Aarav', age: 34, about: 'Laptop, keyboard only' },
  { id: 'lena', name: 'Lena', age: 41, about: 'Laptop, first visit' },
];
export const shapes: Record<TesterId, string> = {
  rosa: 'M12 1.5a10.5 10.5 0 1 0 0 21a10.5 10.5 0 1 0 0-21z', omar: 'M12 1.5L23.5 22H.5z', mei: 'M12 .5L23.5 12L12 23.5L.5 12z',
  aarav: 'M2.5 2.5H21.5V21.5H2.5z', lena: 'M8 1.5H16V8H22.5V16H16V22.5H8V16H1.5V8H8z',
};
const ink = '#0F1A4A';
const mouths: Record<Mood, string> = { calm: 'M38 74Q51 86 65 74', unsure: 'M42 80L62 76', stuck: 'M41 80H62' };
const looks: Record<Mood, [number, number]> = { calm: [3, 2], unsure: [3, -1], stuck: [0, 6] };
const brows = 'M27 45L45 39M76 45L58 39';

export function Guy({ id, width, mood = 'calm', head = false, leg = ink, off = 6, look, style }: {
  id: TesterId; width: number; mood?: Mood; head?: boolean; leg?: string; off?: number; look?: [number, number]; style?: CSSProperties;
}) {
  const [x, y] = look ?? looks[mood];
  return (
    <svg className={`guy c-${id}`} width={width} height={Math.round(width * (head ? 1.01 : 1.24))} viewBox={`0 0 104 ${head ? 105 : 129}`} aria-hidden="true" style={style}>
      {!head && <path d="M38 90V124H28M66 90V124H76" fill="none" stroke={leg} strokeWidth="6" strokeLinejoin="round" />}
      <g transform={`translate(${3 + off} ${4 + off}) scale(4)`}><path d={shapes[id]} fill="var(--g)" /></g>
      <g transform="translate(3 4) scale(4)"><path d={shapes[id]} style={{ fill: 'var(--f)' }} stroke="#fff" strokeWidth=".6" /></g>
      <circle cx="37" cy="55" r="11" fill="#fff" /><circle cx="66" cy="55" r="11" fill="#fff" />
      <circle cx={37 + x} cy={55 + y} r="5" fill={ink} /><circle cx={66 + x} cy={55 + y} r="5" fill={ink} />
      {mood === 'stuck' && <><path d={brows} stroke="#fff" strokeWidth="10" strokeLinecap="round" /><path d={brows} stroke={ink} strokeWidth="5" strokeLinecap="round" /></>}
      <path d={mouths[mood]} fill="none" stroke="#fff" strokeWidth="11" strokeLinecap="round" />
      <path d={mouths[mood]} fill="none" stroke={ink} strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

/** The stripes and dots that Aarav and Lena are printed with. Used once, in the layout. */
export const PrintPatterns = () => (
  <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><defs>
    <pattern id="stripes" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="4" height="4" fill="#fff" /><rect width="2.7" height="4" fill="#1B45C4" /></pattern>
    <pattern id="dots" width="3.4" height="3.4" patternUnits="userSpaceOnUse" patternTransform="rotate(20)"><rect width="3.4" height="3.4" fill="#FFD12E" /><circle cx="1.7" cy="1.7" r=".7" fill="#1B45C4" /></pattern>
  </defs></svg>
);
