import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Bricolage_Grotesque, Public_Sans } from 'next/font/google';
import { PrintPatterns } from '../src/ui/Guy.tsx';
import './globals.css';

const bricolage = Bricolage_Grotesque({ subsets: ['latin'], axes: ['opsz'], variable: '--font-bricolage' });
const publicSans = Public_Sans({ subsets: ['latin'], variable: '--font-public' });
export const metadata: Metadata = { title: { default: 'Crash Test Users', template: '%s, Crash Test Users' }, description: 'See where people get stuck on your website.' };

export default ({ children }: { children: ReactNode }) => (
  <html lang="en" className={`${bricolage.variable} ${publicSans.variable}`}><body><PrintPatterns />{children}</body></html>
);
