import Link from 'next/link';

const links = [['new', '/new', 'New test'], ['testers', '/testers', 'Testers']] as const;
export const TopBar = ({ current }: { current?: 'new' | 'testers' }) => (
  <header className="top"><Link className="name" href="/">Crash Test Users</Link>{links.map(([id, href, name]) => <Link key={id} href={href} aria-current={current === id ? 'page' : undefined}>{name}</Link>)}</header>
);
export const Foot = ({ note }: { note?: string }) => <footer className="foot on-ink"><span>AI testers. They don’t replace real people.</span>{note && <b>{note}</b>}</footer>;
