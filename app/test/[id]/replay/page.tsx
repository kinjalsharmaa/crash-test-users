import type { Metadata } from 'next';
import { Replay } from '../../../../src/ui/Replay.tsx';

export const metadata: Metadata = { title: 'Replay' };
type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tester?: string | string[]; step?: string | string[] }> };
export default async ({ params, searchParams }: Props) => { const [{ id }, { tester, step }] = [await params, await searchParams]; return <Replay id={id} tester={String(tester ?? '')} step={Number(step) || undefined} />; };
