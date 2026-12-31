// npm run setup:check  -  Tests your Supabase project and says in plain words what is missing.
// It makes two pretend visitors and one test, checks the privacy rules with them, then deletes all three.
import { existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { must } from '../data/must.ts';

if (existsSync('.env.local')) process.loadEnvFile('.env.local');
const env = (name: string) => process.env[name]?.trim() ?? '';
const url = env('NEXT_PUBLIC_SUPABASE_URL'), open = env('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), secret = env('SUPABASE_SECRET_KEY');
const good = (what: string) => console.log(`  ok    ${what}`);
const stop = (what: string, fix: string): never => { console.log(`  FIX   ${what}\n        ${fix}\n`); process.exit(1); };
const text = (e: unknown) => (e instanceof Error ? e.message : String(e));

console.log('\nChecking your setup\n');
if (!/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url) && !url.startsWith('http://127.0.0.1')) stop('NEXT_PUBLIC_SUPABASE_URL', url ? 'It should look like https://abcdefgh.supabase.co, with nothing after it.' : 'It is empty in .env.local.');
if (!open.startsWith('sb_publishable_')) stop('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', open ? 'It should start with sb_publishable_. Check the two keys are not swapped.' : 'It is empty in .env.local.');
if (!secret.startsWith('sb_secret_')) stop('SUPABASE_SECRET_KEY', secret ? 'It should start with sb_secret_. Check the two keys are not swapped.' : 'It is empty in .env.local.');
good('All three values are in .env.local');

const noSave = { auth: { persistSession: false, autoRefreshToken: false } };
const worker = createClient(url, secret, noSave), visitor = createClient(url, open, noSave), stranger = createClient(url, open, noSave);
const users: string[] = [];
const finish = async () => { for (const id of users) { const { error } = await worker.auth.admin.deleteUser(id); if (error) console.log(`  note  Could not delete a pretend visitor: ${error.message}`); } };
try {
  await must(Promise.resolve(worker.from('findings').select('same_as').limit(1)).then((r) => (r.error ? r : worker.from('app_limits').select('id').limit(1)))).catch((e) => {
    if (/fetch failed/i.test(text(e))) stop('Can’t reach your project', 'Check NEXT_PUBLIC_SUPABASE_URL, and that the project isn’t paused.');
    if (/api key|jwt/i.test(text(e))) stop('The secret key was refused', 'Copy SUPABASE_SECRET_KEY again.');
    stop('The database needs setting up, or an update', `Run supabase/setup.sql in the SQL Editor. (${text(e)})`);
  });
  good('The database is set up');
  let captcha = false;
  for (const who of [visitor, stranger]) {
    let { data, error } = await who.auth.signInAnonymously();
    if (error && /captcha/i.test(error.message)) { // good: robots are kept out. Come in with the secret key instead.
      captcha = true;
      const email = `setup-check-${crypto.randomUUID()}@example.com`; // never gets a message
      await must(worker.auth.admin.createUser({ email, email_confirm: true }));
      const { hashed_token } = (await must<{ properties: { hashed_token: string } }>(worker.auth.admin.generateLink({ type: 'magiclink', email }))).properties;
      ({ data, error } = await who.auth.verifyOtp({ type: 'magiclink', token_hash: hashed_token }));
    }
    if (error) { await finish(); stop('A visitor couldn’t start', /disabled/i.test(error.message) ? 'Turn on "Allow anonymous sign-ins" in Authentication > Sign In / Providers, then save.' : error.message); }
    users.push(data.user!.id);
  }
  good('Visitors can start without an email');
  if (captcha) good('Robots are kept out (captcha is on)'); else console.log('  note  The captcha is off. That’s fine on your own computer, but switch it on before going online.');

  // Listen for live updates before anything happens
  let heard = false;
  const ready = new Promise<void>((done) => {
    visitor.channel('setup-check').on('postgres_changes', { event: '*', schema: 'public', table: 'tester_runs' }, () => { heard = true; }).subscribe((s) => { if (s === 'SUBSCRIBED') setTimeout(done, 2500); });
    setTimeout(done, 12_000);
  });
  await ready;
  const test = await must<string>(visitor.rpc('start_test', { p_kind: 'demo', p_link: 'setup check', p_task: 'Setup check', p_permission: true, p_testers: ['lena'] }));
  if ((await must<unknown[]>(visitor.from('tests').select('id').eq('id', test))).length !== 1) throw new Error('A visitor can’t see their own test.');
  if ((await must<unknown[]>(stranger.from('tests').select('id').eq('id', test))).length !== 0) throw new Error('A stranger can see someone else’s test. Don’t use this project yet.');
  good('Tests are private to the person who started them');
  await must(visitor.rpc('ask_testers', { p_test: test, p_wanted: 'stop' }));

  const path = `${test}/check/step-01.png`, dot = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  await must(worker.storage.from('screenshots').upload(path, dot, { contentType: 'image/png', upsert: true }));
  const mine = await visitor.storage.from('screenshots').download(path), theirs = await stranger.storage.from('screenshots').download(path);
  await worker.storage.from('screenshots').remove([path]);
  if (!mine.data) throw new Error('A visitor can’t see their own screenshots.');
  if (theirs.data) throw new Error('A stranger can see someone else’s screenshots. Don’t use this project yet.');
  good('Screenshots are private too');

  // Share links: on, read by a stranger, off again
  const mayRead = async () => (await must<unknown[]>(stranger.from('tests').select('id').eq('id', test))).length === 1;
  await must(worker.from('tester_runs').update({ status: 'stopped' }).eq('test_id', test)); await must(worker.from('tests').update({ report: 'ready' }).eq('id', test));
  const key = await must<string>(visitor.rpc('share_test', { p_test: test, p_on: true }));
  await must(stranger.rpc('open_shared', { p_key: key })); const on = await mayRead();
  await must(visitor.rpc('share_test', { p_test: test, p_on: false })); const off = !(await mayRead());
  if (!on) throw new Error('A share link doesn’t open.');
  if (!off) throw new Error('A share link still works after it was switched off. Don’t use this project yet.');
  good('Share links open, and stop when you switch them off');

  for (let i = 0; i < 40 && !heard; i++) await new Promise((d) => setTimeout(d, 200));
  if (heard) good('Live updates arrive'); else console.log('  note  Live updates didn’t arrive. The app still works, but the screen updates every 3 seconds.');
  await must(visitor.rpc('delete_my_data'));
  if ((await must<unknown[]>(worker.from('tests').select('id').eq('id', test))).length || (await worker.auth.admin.getUserById(users[0]!)).data.user) throw new Error('"Delete my data" left something behind.');
  users.shift(); good('"Delete my data" removes the tests and the account');
  await finish();
  const github = await fetch(new URL('/auth/v1/settings', url), { headers: { apikey: open } }).then((r) => r.json()).then((s) => !!s.external?.github, () => false);
  if (github) good('GitHub sign-in is switched on'); else console.log('  note  GitHub sign-in is still off. Everything else works. The README shows how to turn it on.');
  console.log(`\nAll set. Start the app with: npm run dev, then open http://localhost:3200\n`);
  process.exit(0);
} catch (error) { await finish(); stop('Something isn’t right', text(error)); }
