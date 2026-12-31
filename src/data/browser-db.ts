// How the website talks to the database. It only has the public key, so the privacy rules always apply.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { proveHuman } from './human.ts';
import { must } from './must.ts';
import type { RunRow, TestKind } from './types.ts';

let client: SupabaseClient | null = null;
/** Null until the two public Supabase values are in .env.local. */
export function db(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key || !key.startsWith('sb_publishable_')) return null; // never use a secret key here
  return (client ??= createClient(url, key, { auth: { flowType: 'pkce' } })) // pkce: signing in never puts a key in the address bar;
}

/** Signs a visitor in quietly as a guest, if they aren't signed in yet. */
export async function beSomeone(d: SupabaseClient) {
  if ((await d.auth.getSession()).data.session) return;
  const captchaToken = await proveHuman();
  const { error } = await d.auth.signInAnonymously(captchaToken ? { options: { captchaToken } } : undefined);
  if (error) throw error;
}

export type StartResult = { ok: true; testId: string } | { ok: false; message: string; openTest?: string };
const plain: [RegExp, string][] = [
  [/anonymous sign-ins are disabled/i, 'Turn on anonymous sign-ins in Supabase first.'],
  [/could not find the function|schema cache/i, 'The database needs an update. Run supabase/setup.sql in Supabase.'],
  [/human_check|captcha/i, 'Couldn’t check that you’re a person. Try again.'],
  [/rate limit/i, 'Too many new visitors just now. Try again in an hour.'],
  [/spend_limit/, 'Today’s AI budget is used up. Try again tomorrow.'],
  [/no_testers/, 'Choose at least one tester.'],
  [/no_permission/, 'Tick the box to send in the testers.'],
  [/check constraint/, 'Check the link and the task, then try again.'],
  [/fetch|network/i, 'Can’t connect. Check your internet and try again.'],
];

/** Signs the visitor in quietly (no email needed), then puts their test in the queue. */
export async function startTest(kind: TestKind, link: string, task: string, permission: boolean, testers: string[]): Promise<StartResult> {
  const d = db();
  if (!d) return { ok: false, message: 'Add your Supabase keys to .env.local first.' };
  try {
    await beSomeone(d);
    return { ok: true, testId: await must<string>(d.rpc('start_test', { p_kind: kind, p_link: link, p_task: task, p_permission: permission, p_testers: testers })) };
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    if (text.includes('already_running')) {
      const [open] = await must<RunRow[]>(d.from('tester_runs').select('test_id').in('status', ['waiting', 'running', 'paused']).limit(1)).catch(() => []);
      return { ok: false, message: 'You already have a test running.', openTest: open?.test_id };
    }
    const [, most, hours] = /daily_limit:(\d+):(\d+)/.exec(text) ?? [];
    if (most) return { ok: false, message: `That’s your ${most} tests for today. Try again in ${hours} ${hours === '1' ? 'hour' : 'hours'}.` };
    return { ok: false, message: plain.find(([rule]) => rule.test(text))?.[1] ?? 'Something went wrong. Try again.' };
  }
}
export const demoTask = 'Book two tickets for Friday 8 January, in the evening';
