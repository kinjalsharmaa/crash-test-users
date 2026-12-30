'use client';
import Link from 'next/link';
import { useMe } from '../data/account.ts';
import { DemoButton } from './DemoButton.tsx';
import { Menu } from './TopBar.tsx';

export function HomeNav() {
  const { state } = useMe(), mine = state === 'guest' || state === 'member';
  const last = <>{mine && <Link href="/tests">My tests</Link>}{state !== 'member' && <Link href="/sign-in">Sign in</Link>}</>;
  return <nav className="nav" aria-label="Main"><b>Crash Test Users</b><a href="#how">How it works</a><a href="#report">Sample report</a><div className="max-[860px]:hidden"><DemoButton className="whitespace-nowrap">Watch a sample test</DemoButton></div>{last}<Menu><DemoButton>Watch a sample test</DemoButton><a href="#report">Sample report</a>{last}</Menu></nav>;
}
