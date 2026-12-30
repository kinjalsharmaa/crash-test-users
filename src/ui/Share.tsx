'use client';
// The share button on a report, and the page a share link opens.
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { beSomeone, db } from '../data/browser-db.ts';
import { must } from '../data/must.ts';
import { Icon } from './Icon.tsx';
import { Report } from './Report.tsx';
import { StateScreen } from './StateScreen.tsx';

export function ShareButton({ testId }: { testId: string }) {
  const [key, setKey] = useState<string | null>(null), [ready, setReady] = useState(false), [said, setSaid] = useState(''), [byHand, setByHand] = useState(false);
  useEffect(() => { must<{ key: string }[]>(db()!.from('shares').select('key').eq('test_id', testId)).then(([s]) => { setKey(s?.key ?? null); setReady(true); }, () => {}); }, [testId]);
  if (!ready) return null; // also when the database is from before Stage 4
  const turn = (on: boolean) => must<string | null>(db()!.rpc('share_test', { p_test: testId, p_on: on }));
  const link = `${location.origin}/shared/${key}`;
  const copy = async () => {
    setSaid(''); setByHand(false);
    let k = key;
    try { k ??= await turn(true); setKey(k); } catch { return setSaid('Couldn’t make a link. Try again.'); }
    try { await navigator.clipboard.writeText(`${location.origin}/shared/${k}`); setSaid('Link copied'); } catch { setByHand(true); }
  };
  const off = async () => { try { await turn(false); setKey(null); setByHand(false); setSaid('The link is off'); } catch { setSaid('Still on. Try again.'); } };
  return (
    <><button className="btn" onClick={() => void copy()}><Icon name="copy" />Copy share link</button>
      <div className="basis-full text-lg font-semibold"><span role="status">{said}</span>{key && <>{said && '. '}Anyone with the link can read this report. <button className="lnk" onClick={() => void off()}>Switch it off</button></>}
        {byHand && key && <input className="in mt-2 max-w-[620px]" readOnly aria-label="Share link" value={link} onFocus={(e) => e.target.select()} />}</div></>
  );
}

export function Shared({ shareKey }: { shareKey: string }) {
  const [id, setId] = useState(''), [state, setState] = useState<'loading' | 'off' | 'offline' | 'no_setup'>('loading'), [tries, setTries] = useState(0);
  useEffect(() => {
    const d = db();
    if (!d) return setState('no_setup');
    let gone = false; setState('loading');
    beSomeone(d).then(() => must<string>(d.rpc('open_shared', { p_key: shareKey }))).then((t) => { if (!gone) setId(t); }, (e) => { if (!gone) setState(/no_share/.test(String(e)) ? 'off' : 'offline'); });
    return () => { gone = true; };
  }, [shareKey, tries]);
  if (id) return <Report id={id} />;
  if (state === 'off') return <StateScreen kind="empty" title="This link is off" line="Ask for a new one." who="rosa"><Link className="btn p big" href="/new">Start a test</Link></StateScreen>;
  if (state === 'loading') return <StateScreen kind="loading" title="Opening the report" who="mei" />;
  return <StateScreen kind="error" title="Can’t open it" line="Check your internet, then try again." who="lena"><button className="btn p big" onClick={() => setTries(tries + 1)}>Try again</button></StateScreen>;
}
