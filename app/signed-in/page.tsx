import type { Metadata } from 'next';
import { SignedIn } from '../../src/ui/SignIn.tsx';

export const metadata: Metadata = { title: 'Signing in' };
export default () => <SignedIn />;
