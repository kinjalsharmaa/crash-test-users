import type { Metadata } from 'next';
import { Report } from '../../../../src/ui/Report.tsx';

export const metadata: Metadata = { title: 'Report' };
export default async ({ params }: { params: Promise<{ id: string }> }) => <Report id={(await params).id} />;
