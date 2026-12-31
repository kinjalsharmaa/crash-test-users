'use client';
// Every page of a report loads the same test, and waits politely until the report is ready.
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useLiveTest, type LiveTest } from '../data/use-live-test.ts';
import { cantShow } from './cant-show.tsx';
import { StateScreen } from './StateScreen.tsx';
import { Foot, TopBar } from './TopBar.tsx';

export const BackToReport = ({ id }: { id: string }) => <p className="mb-5 font-bold"><Link href={`/test/${id}/report`}>Back to the report</Link></p>;

export function ReportFrame({ id, children }: { id: string; children: (data: LiveTest) => ReactNode }) {
  const { data, state, offline } = useLiveTest(id);
  if (!data || state === 'old_setup') return cantShow(state, offline);
  if (data.test.report !== 'ready') return <StateScreen kind="loading" title={data.test.report === 'writing' ? 'Writing the report' : 'Not ready yet'} line={offline ? 'You’re offline. Still trying.' : 'This page opens by itself.'} who="mei"><Link className="btn" href={`/test/${id}`}>Watch the testers</Link></StateScreen>;
  return <><TopBar /><main>{children(data)}</main><Foot note={data.recorded ? (data.test.kind === 'demo' ? 'Recorded scripted demo' : 'Recorded test') : data.test.kind === 'demo' ? 'Scripted demo' : undefined} /></>;
}
