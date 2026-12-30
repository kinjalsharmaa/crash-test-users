import Link from 'next/link';
import { StateScreen } from '../src/ui/StateScreen.tsx';

export default () => <StateScreen kind="empty" title="Nobody’s here" line="This page doesn’t exist." who="omar"><Link className="btn b big" href="/">Go home</Link></StateScreen>;
