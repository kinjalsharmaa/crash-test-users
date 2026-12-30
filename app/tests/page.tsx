import type { Metadata } from 'next';
import { MyTests } from '../../src/ui/MyTests.tsx';

export const metadata: Metadata = { title: 'My tests' };
export default () => <MyTests />;
