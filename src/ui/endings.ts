// What to say when a test ends, in few words. Used for the big screen (nothing was saved) and the end card.
import type { RunRow } from '../data/types.ts';

const titles: Record<string, string> = {
  login_needed: 'The door’s locked', no_robots: 'No robots allowed', private: 'That address is private', blocked_link: 'That address is private',
  not_found: 'Nobody’s home', too_slow: 'Too slow to open', unsupported: 'Testers can’t use this page', not_http: 'Is that a link?', not_a_link: 'Is that a link?',
  user_stopped: 'You stopped the test', step_limit: 'Out of steps', time_limit: 'Out of time', spend_limit: 'Spending limit reached', needs_person: 'This needs a person',
  ai_error: 'The AI gave up', ai_limit: 'Out of AI for today', no_key: 'No Gemini key yet', worker_lost: 'The test was cut off', not_saved: 'The site stopped', broke: 'Something broke',
};
export function endingTitle(run: Pick<RunRow, 'status' | 'reason'>, name: string): string {
  if (run.status === 'finished') return `${name} finished`;
  if (run.status === 'stuck') return `${name} got stuck`;
  return titles[run.reason ?? ''] ?? 'The test stopped';
}
/** False when the run says nothing about the website, so it must not count as a result. */
export const isComplete = (run: Pick<RunRow, 'reason'>) => !['ai_error', 'ai_limit', 'no_key', 'worker_lost', 'not_saved', 'broke', 'user_stopped', 'spend_limit'].includes(run.reason ?? '');
