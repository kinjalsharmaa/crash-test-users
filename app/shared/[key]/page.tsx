import type { Metadata } from 'next';
import { Shared } from '../../../src/ui/Share.tsx';

// The address is the key, so keep it out of search engines and away from sites linked in the report
export const metadata: Metadata = { title: 'Shared report', robots: { index: false }, referrer: 'no-referrer' };
export default async ({ params }: { params: Promise<{ key: string }> }) => <Shared shareKey={(await params).key} />;
