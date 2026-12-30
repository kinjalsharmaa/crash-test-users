import type { Metadata } from 'next';
import { NewTest } from '../../src/ui/NewTest.tsx';

export const metadata: Metadata = { title: 'New test' };
export default () => <NewTest />;
