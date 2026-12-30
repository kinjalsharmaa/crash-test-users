// Meet the testers: one short page each.
import Link from 'next/link';
import { cast, Guy, type TesterId } from './Guy.tsx';
import { Foot, TopBar } from './TopBar.tsx';

const more: Record<TesterId, { style: string; stuck: string }> = {
  rosa: { style: 'Reads everything first', stuck: 'Small text' }, omar: { style: 'Skips text, taps fast', stuck: 'Buttons out of reach' }, mei: { style: 'Follows headings and icons', stuck: 'Things that look alike' },
  aarav: { style: 'Only uses keys', stuck: 'Anything that needs a mouse' }, lena: { style: 'Looks for words she knows', stuck: 'Unexplained words' },
};
export function TesterPage({ id }: { id: TesterId }) {
  const p = cast.find((c) => c.id === id)!;
  return (
    <><TopBar current="testers" /><main className="grow">
      <section className="part on-blue !pb-0"><div className="w">
        <h1 className="h1 !text-white">Meet the testers</h1><p className="mt-4 text-xl font-semibold">All five are AI.</p>
        <nav className="meet" aria-label="Testers">{cast.map((c) => <Link key={c.id} href={`/testers/${c.id}`} scroll={false} aria-current={c.id === id ? 'page' : undefined}><Guy id={c.id} width={150} leg={c.id === id ? undefined : '#fff'} /><b>{c.name}</b></Link>)}</nav>
      </div></section>
      <section className="part on-yellow !py-11"><div className="w info">
        <div><h2 className="h2">{p.name}, {p.age}</h2><p className="mt-2 text-xl font-bold">{p.about}</p></div>
        <div><p>Style</p><b>{more[id].style}</b></div><div><p>Gets stuck on</p><b>{more[id].stuck}</b></div>
      </div></section>
      <section className="part !py-11"><div className="w flex flex-wrap items-center justify-between gap-5"><p className="max-w-[36em] text-lg">One made-up person each, not everyone like them. Real people still know best.</p><Link className="btn p big" href="/new">Start a test</Link></div></section>
    </main><Foot /></>
  );
}
