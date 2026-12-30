'use client';
// Who is using the website: nobody yet, a guest, or someone signed in with GitHub.
import { useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { beSomeone, db } from './browser-db.ts';
import { must } from './must.ts';

export type Me = { state: 'loading' | 'nobody' | 'guest' | 'member'; user: User | null };
export function useMe(): Me {
  const [me, setMe] = useState<Me>({ state: 'loading', user: null });
  useEffect(() => {
    const d = db();
    if (!d) return setMe({ state: 'nobody', user: null });
    const { data } = d.auth.onAuthStateChange((_event, session) => setMe(session ? { state: session.user.is_anonymous ? 'guest' : 'member', user: session.user } : { state: 'nobody', user: null }));
    return () => data.subscription.unsubscribe();
  }, []);
  return me;
}

const ticketKey = 'crash-test-users-ticket';
/** Leaves for GitHub. A guest first packs their tests, so they can come along to the account. */
export async function goToGitHub(): Promise<string | null> {
  const d = db();
  if (!d) return 'Add your Supabase keys to .env.local first.';
  // GitHub sign-in is switched on in Supabase, by hand. Ask first: Supabase would only show a page of code.
  const on = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! } }).then((r) => r.json()).then((s) => !!s.external?.github, () => null);
  if (on === null) return 'Can’t connect. Check your internet and try again.';
  if (!on) return 'GitHub sign-in isn’t switched on yet.';
  localStorage.removeItem(ticketKey);
  if ((await d.auth.getSession()).data.session?.user.is_anonymous) {
    try { localStorage.setItem(ticketKey, await must<string>(d.rpc('pack_my_tests'))); } catch { return 'Your tests can’t come along yet, so nothing was changed. Try again.'; }
  }
  const { error } = await d.auth.signInWithOAuth({ provider: 'github', options: { redirectTo: `${location.origin}/signed-in` } });
  return error ? 'Couldn’t reach GitHub. Try again.' : null;
}

let finishing: Promise<'ok' | 'failed' | 'tests_left'> | null = null; // React may ask twice, a ticket works once
/** Back from GitHub: check that it worked, then unpack the guest's tests. */
export const finishSignIn = () => (finishing ??= (async () => {
  const d = db();
  if (!d) return 'failed';
  const { error } = await d.auth.initialize(); // Supabase reads the reply from the address bar here
  const user = (await d.auth.getSession()).data.session?.user;
  if (error || !user || user.is_anonymous) return 'failed';
  const ticket = localStorage.getItem(ticketKey);
  if (!ticket) return 'ok';
  for (let tries = 1; tries <= 3; tries++) {
    try { await must(d.rpc('unpack_my_tests', { p_key: ticket })); localStorage.removeItem(ticketKey); return 'ok'; } catch { await new Promise((r) => setTimeout(r, 500 * tries)); }
  }
  return 'tests_left';
})().finally(() => { finishing = null; }));

export const signOut = () => db()!.auth.signOut({ scope: 'local' }); // only here, not on your other devices

export async function deleteMyData(): Promise<string | null> {
  const d = db()!;
  try { await must(d.rpc('delete_my_data')); } catch (e) { return /still_running/.test(String(e)) ? 'A test is still running. Stop it first.' : 'Nothing was deleted. Try again.'; }
  await d.auth.signOut({ scope: 'local' }).catch(() => {});
  localStorage.removeItem(ticketKey);
  return null;
}

/** Null when there is nothing saved. */
export async function defaultTesters(): Promise<string[] | null> {
  const d = db();
  if (!d || !(await d.auth.getSession()).data.session) return null;
  return (await must<{ default_testers: string[] }[]>(d.from('profiles').select('default_testers')).catch(() => []))[0]?.default_testers ?? null;
}
export async function saveDefaultTesters(testers: string[]) { const d = db()!; await beSomeone(d); await must(d.rpc('set_default_testers', { p_testers: testers })); }
