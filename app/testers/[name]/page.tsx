import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cast } from '../../../src/ui/Guy.tsx';
import { TesterPage } from '../../../src/ui/TesterPage.tsx';

export const metadata: Metadata = { title: 'Testers' };
export const generateStaticParams = () => cast.map((p) => ({ name: p.id }));
export default async ({ params }: { params: Promise<{ name: string }> }) => { const { name } = await params, p = cast.find((c) => c.id === name); if (!p) notFound(); return <TesterPage id={p.id} />; };
