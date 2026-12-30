'use client';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useMe } from '../data/account.ts';
import { Icon } from './Icon.tsx';

type Page = 'new' | 'tests' | 'testers' | 'settings' | 'signin';
const links: [Page, string, string][] = [['new', '/new', 'New test'], ['tests', '/tests', 'My tests'], ['testers', '/testers', 'Testers'], ['settings', '/settings', 'Settings']];
export function TopBar({ current }: { current?: Page }) {
  const { state } = useMe(), out = state === 'guest' || state === 'nobody';
  const all = [...links, ...(out ? [['signin', '/sign-in', 'Sign in'] as const] : [])].map(([id, href, name]) => <Link key={id} href={href} aria-current={current === id ? 'page' : undefined}>{name}</Link>);
  return <header className="top"><Link className="name" href="/">Crash Test Users</Link><nav className="wide" aria-label="Main">{all}</nav><Menu>{all}</Menu></header>;
}
/** The same links behind one button, on phones. */
export const Menu = ({ children }: { children: ReactNode }) => <details className="menu"><summary><Icon name="menu" size={22} />Menu</summary><nav aria-label="Menu" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) e.currentTarget.closest('details')!.open = false; }}>{children}</nav></details>;
export const Foot = ({ note }: { note?: string }) => <footer className="foot on-ink"><span>AI testers. They don’t replace real people.</span>{note && <b>{note}</b>}</footer>;
