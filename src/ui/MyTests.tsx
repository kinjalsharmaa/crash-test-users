'use client';
// Every test you ran, newest first.
import Link from 'next/link';
import { useMe } from '../data/account.ts';
import { useMyTests, useSide } from '../data/my-tests.ts';
import { screenshotPath, type MyTest } from '../data/types.ts';
import { useScreenshot } from '../data/use-live-test.ts';
import { BeforeAfter } from './BeforeAfter.tsx';
import { cantShow } from './cant-show.tsx';
import { Guy, type TesterId } from './Guy.tsx';
import { Icon } from './Icon.tsx';
import { dayOf, plural, siteName, sortResults } from './report-words.ts';
import { StateScreen } from './StateScreen.tsx';
import { Foot, TopBar } from './TopBar.tsx';

function Change({ t }: { t: MyTest }) {
  const more = t.problems - t.earlier_problems;
  if (t.report !== 'ready') return null;
  if (t.compared_with) return <span className="chg">{more ? <><Icon name={more < 0 ? 'down' : 'up'} />{Math.abs(more)} {more < 0 ? 'fewer' : 'more'}</> : 'Same number'}</span>;
  return <span className="chg">{t.first_time ? 'First test' : ''}</span>;
}
function Row({ t }: { t: MyTest }) {
  const seen = t.pictures_deleted_at ? undefined : t.runs.find((r) => r.looking_at > 0), picture = useScreenshot(seen ? screenshotPath(t.id, seen.id, 1) : null);
  const { counted, finished } = sortResults(t.runs), done = t.report === 'ready';
  return (
    <li><Link className="tr" href={`/test/${t.id}${done ? '/report' : ''}`}>
      <span className="th">{picture ? <img src={picture.url} alt="" /> : <Guy id={(t.runs[0]?.tester ?? 'lena') as TesterId} width={92} head />}</span>
      <span className="min-w-0"><h2 className="break-words text-[30px] font-extrabold leading-tight tracking-tight max-[860px]:text-2xl">{siteName(t)}</h2><span className="block">{dayOf(t.created_at, true)}{t.kind === 'demo' && ', scripted demo'}</span><span className="block break-words">{t.task}</span></span>
      <span><span className="flex gap-1">{t.runs.map((r) => <Guy key={r.id} id={r.tester as TesterId} width={38} head mood={r.status === 'stuck' ? 'stuck' : 'calm'} />)}</span>
        <b className="mt-2 block text-[19px]">{!done ? 'Still going' : counted.length ? <>{finished.length} of {counted.length} finished<br />{plural(t.problems, 'problem')}</> : 'No result'}</b></span>
      <Change t={t} />
    </Link></li>
  );
}
export function MyTests() {
  const me = useMe(), { tests, state } = useMyTests(me.state === 'loading' ? undefined : me.user?.id ?? null);
  const latest = tests?.find((t) => t.compared_with), after = useSide(latest?.id), before = useSide(latest?.compared_with);
  if (state === 'no_setup' || state === 'old_setup') return cantShow(state, false);
  if (!tests) return state === 'offline' ? <StateScreen kind="error" title="You’re offline" line="Your tests are safe. Still trying." who="lena" /> : <StateScreen kind="loading" title="Finding your tests" who="mei" />;
  if (!tests.length) return <StateScreen kind="empty" title="No tests yet" line={me.state === 'member' ? undefined : 'Have an account? Sign in to see your tests.'} who="rosa"><Link className="btn p big" href="/new">Start a test</Link></StateScreen>;
  return (
    <><TopBar current="tests" /><main className="grow">
      <section className="part"><div className="w">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-6"><h1 className="h1">My tests</h1><Link className="btn p big" href="/new"><Icon name="plus" size={26} />New test</Link></div>
        {me.state === 'guest' && <p className="mb-7 bg-yellow px-5 py-4 text-xl font-bold">Only saved in this browser. <Link href="/sign-in">Sign in to keep them</Link></p>}
        <ul className="border-b-4 border-ink">{tests.map((t) => <Row key={t.id} t={t} />)}</ul>
        {tests.length === 100 && <p className="mt-4">Your newest 100 tests.</p>}
      </div></section>
      {before && after && <BeforeAfter before={before} after={after} />}
    </main><Foot /></>
  );
}
