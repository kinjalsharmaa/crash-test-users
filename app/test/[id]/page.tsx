import type { Metadata } from 'next';
import { LiveTest } from '../../../src/ui/LiveTest.tsx';

export const metadata: Metadata = { title: 'Live test' };
export default async ({ params }: { params: Promise<{ id: string }> }) => <LiveTest id={(await params).id} />;
