import type { Metadata } from 'next';
import { ProblemPage } from '../../../../../src/ui/ProblemPage.tsx';

export const metadata: Metadata = { title: 'Problem' };
export default async ({ params }: { params: Promise<{ id: string; place: string }> }) => { const { id, place } = await params; return <ProblemPage id={id} place={Number(place)} />; };
