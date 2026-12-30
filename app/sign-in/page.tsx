import type { Metadata } from 'next';
import { SignIn } from '../../src/ui/SignIn.tsx';

export const metadata: Metadata = { title: 'Sign in' };
export default () => <SignIn />;
