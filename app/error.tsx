'use client';
import { StateScreen } from '../src/ui/StateScreen.tsx';

export default ({ reset }: { reset: () => void }) => <StateScreen kind="error" title="Something broke" line="Your tests are safe." who="mei"><button className="btn p big" onClick={reset}>Try again</button></StateScreen>;
