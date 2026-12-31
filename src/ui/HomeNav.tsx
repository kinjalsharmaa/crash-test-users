'use client';
import Link from 'next/link';
import { useMe } from '../data/account.ts';
import { Menu } from './TopBar.tsx';

export function HomeNav() {
  const { state } = useMe(), mine = state === 'guest' || state === 'member';
  const last = <>{mine && <Link href="/tests">My tests</Link>}{state !== 'member' && <Link href="/sign-in">Sign in</Link>}</>;
  return <nav className="nav" aria-label="Main"><b>Crash Test Users</b><a href="#how">How it works</a><a href="#report">Sample report</a><div className="max-[860px]:hidden"><Link className="whitespace-nowrap" href="/test/sample">Watch a sample test</Link></div>{last}<Menu><Link href="/test/sample">Watch a sample test</Link><a href="#report">Sample report</a>{last}</Menu></nav>;
}
