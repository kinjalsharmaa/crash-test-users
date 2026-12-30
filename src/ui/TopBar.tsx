import Link from 'next/link';

export const TopBar = ({ current }: { current?: 'new' }) => (
  <header className="top"><Link className="name" href="/">Crash Test Users</Link><Link href="/new" aria-current={current === 'new' ? 'page' : undefined}>New test</Link></header>
);
