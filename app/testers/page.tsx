import type { Metadata } from 'next';
import { TesterPage } from '../../src/ui/TesterPage.tsx';

export const metadata: Metadata = { title: 'Testers' };
export default () => <TesterPage id="rosa" />;
