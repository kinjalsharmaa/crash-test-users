// The real website in a real browser, with the real worker, against the stand-in Supabase. Run: npm run test:web
// It uses the scripted demo, so it is free and never talks to Gemini.
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFakeAI } from '../../src/ai/fake.ts';
import { AIError } from '../../src/ai/types.ts';
import { must } from '../../src/data/must.ts';
import type { RunRow, TestRow } from '../../src/data/types.ts';
import { cleanUp } from '../../src/worker/clean-up.ts';
import { doReport } from '../../src/worker/do-report.ts';
import { doRun } from '../../src/worker/do-run.ts';
import { startFakeSupabase, testKeys } from '../support/fake-supabase.ts';

const site = 'http://localhost:3101', shots = process.env.SHOTS; // SHOTS=<folder> also saves pictures
let s: Awaited<ReturnType<typeof startFakeSupabase>>, web: ChildProcess, browser: Browser, axe: string, working = true;
const noneLeft = () => ({ ...createFakeAI([]), nextStep: async () => { throw Object.assign(new AIError('Today’s allowance is used up. Try again in about 16 hours.'), { usedUp: true }); } }); // only non-demo tests get this AI
const loops: Promise<void>[] = [], crashes: string[] = [];

beforeAll(async () => {
  s = await startFakeSupabase(4200); s.state.captcha = true; // guests must pass the "are you human?" check
  web = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', '3101'], { env: { ...process.env, NEXT_DIST_DIR: '.next-test' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { if (await fetch(site).then((r) => r.ok, () => false)) break; await new Promise((d) => setTimeout(d, 200)); }
  browser = await chromium.launch();
  axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  const db = createClient(s.url, testKeys.secret, { auth: { persistSession: false } });
  for (let i = 0; i < 4; i++) loops.push((async () => { // four workers, so the tests don't queue behind each other
    while (working) {
      const [test] = await must<TestRow[]>(db.rpc('take_report')).catch(() => []);
      if (test) { await doReport(test, { db, model: 'none', headless: true }); continue; }
      const [run] = await must<RunRow[]>(db.rpc('take_next_run')).catch(() => []);
      if (run) await doRun(run, { db, model: 'none', headless: true, thinkMs: 600, geminiKey: 'not-used', realAI: noneLeft }).catch(() => {}); else await new Promise((d) => setTimeout(d, 300));
    }
  })());
}, 60_000);
afterAll(async () => { working = false; await Promise.all(loops); await browser.close(); web.kill(); await s.close(); expect(crashes, 'errors in the page').toEqual([]); }, 60_000);

const open = async (path: string, o: { width?: number; height?: number; still?: boolean } = {}) => {
  const c = await browser.newContext({ viewport: { width: o.width ?? 1440, height: o.height ?? 900 }, reducedMotion: o.still ? 'reduce' : 'no-preference' });
  await c.route('https://challenges.cloudflare.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: "window.turnstile = { render: (e, o) => { setTimeout(() => o.callback('a-person'), 20); return 'w'; }, remove() {} };" })); // stands in for Cloudflare
  const page = await c.newPage(); page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) crashes.push(m.text()); }); page.on('pageerror', (e) => crashes.push(e.message)); await page.goto(site + path); return page;
};
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: !name.startsWith('live') }); };
const check = async (page: Page, name: string) => {
  await page.waitForTimeout(400); // let the stamp-in motion finish
  await page.evaluate(axe);
  const bad = await page.evaluate(async () => (await (window as any).axe.run()).violations.map((v: any) => `${v.id}: ${v.nodes[0].html.slice(0, 140)}`));
  expect(bad, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
  expect(await page.locator('header a, nav a, nav button, summary').evaluateAll((all) => all.filter((e) => e.getClientRects().length && e.getBoundingClientRect().right > innerWidth).map((e) => e.textContent)), `${name}: cut off`).toEqual([]);
};
// Any of Rosa's early thoughts: the stand-in has no live updates, so a single one can pass unseen
const aThought = /Friday the 8th|evening showing|Two adults|And the second|I need the seats/;
const demo = async (page: Page) => { await page.getByRole('button', { name: 'Watch the scripted demo' }).click(); await page.waitForURL(/\/test\//); };

describe.concurrent('the website', () => {
  it('has pages anyone can use, on a laptop, tablet and phone', async () => {
    await Promise.all([[1440, 900], [1024, 768], [390, 844]].map(async ([width, height]) => {
      for (const path of ['/', '/new', '/testers', '/testers/aarav', '/tests', '/settings', '/sign-in', '/signed-in', '/shared/not-a-real-link', '/nothing-here']) { const page = await open(path, { width, height, still: true }); await check(page, `${path} at ${width}`); await shot(page, `page-${width}-${path.slice(1).replaceAll('/', '-') || 'home'}`); await page.context().close(); }
    }));
  }, 60_000);

  it('explains what is missing, and refuses a private link', async () => {
    const page = await open('/new');
    await page.getByRole('button', { name: 'Send in the testers' }).click();
    await page.getByText('Paste a link first.').waitFor();
    expect(await page.evaluate(() => document.activeElement?.id)).toBe('link');
    await page.getByLabel('Website link').fill('http://localhost:3000');
    await page.getByLabel('What should they try?').fill('Find the prices');
    await page.getByText('I own this website').click();
    await page.getByRole('button', { name: 'Send in the testers' }).click();
    await page.getByText('That address is private').waitFor();
    expect(page.url()).toContain('/new');
  }, 30_000);

  it('plays the saved sample without a database, a worker or an account', async () => {
    await Promise.all([[1440, 900], [390, 844]].map(async ([width, height]) => {
      const page = await open('/', { width, height }), asked: string[] = [];
      page.on('request', (r) => { if (!r.url().startsWith(site) && !r.url().startsWith('blob:')) asked.push(r.url()); });
      if (width === 390) await page.getByText('Menu', { exact: true }).click();
      await page.getByRole('link', { name: 'Watch a sample test' }).filter({ visible: true }).click(); await page.waitForURL('**/test/sample');
      await page.getByText('Scripted recording').waitFor();
      await page.getByRole('button', { name: 'Pause' }).click(); await page.getByRole('button', { name: 'Play' }).waitFor();
      const clock = await page.getByRole('timer').innerText(); await page.waitForTimeout(1500); expect(await page.getByRole('timer').innerText()).toBe(clock);
      await page.getByRole('button', { name: 'Play' }).click(); await page.waitForTimeout(3000); expect(await page.getByRole('timer').innerText()).not.toBe(clock);
      await check(page, `sample at ${width}`); await shot(page, `live-sample-${width}`);
      await page.getByRole('button', { name: 'Skip to the end' }).click();
      await page.getByRole('heading', { name: '3 of 5 testers finished. Rosa and Aarav got stuck.' }).waitFor(); await page.getByText('not a real result').waitFor();
      await page.getByRole('link', { name: 'See the report' }).click(); await page.getByRole('heading', { name: '5 problems, worst first' }).waitFor();
      for (const button of ['Copy share link', 'Run the demo again']) expect(await page.getByRole('button', { name: button }).count()).toBe(0);
      await page.waitForTimeout(1200); await check(page, `sample report at ${width}`); await shot(page, `sample-report-${width}`);
      await page.goto(`${site}/test/sample/problem/1`); await page.getByRole('group', { name: 'The steps that prove it' }).waitFor(); await check(page, `sample problem at ${width}`);
      await page.goto(`${site}/test/sample/replay`); await page.getByAltText(/’s page/).waitFor(); expect(await page.getByAltText(/’s page/).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
      expect(asked, 'nothing outside our own site').toEqual([]); await page.context().close();
    }));
  }, 60_000);

  it('lets you choose who goes in', async () => {
    const page = await open('/new'); await page.getByText('1 tester going in').waitFor();
    await page.getByRole('checkbox', { name: /Rosa/ }).focus(); await page.keyboard.press('Space');
    await page.getByText('2 testers going in').waitFor(); await page.getByText('Free Gemini covers about one tester a day').waitFor();
    await page.getByRole('checkbox', { name: /Rosa/ }).press('Space'); await page.getByRole('checkbox', { name: /Lena/ }).press('Space');
    await page.getByLabel('Website link').fill('example.com'); await page.getByLabel('What should they try?').fill('Find the prices');
    await page.getByRole('button', { name: 'Send in the testers' }).click();
    await page.getByText('Choose at least one tester.').waitFor(); await check(page, 'choosing'); await page.context().close();
  }, 30_000);

  it('runs five testers from start to finish, and every problem opens the step that proves it', async () => {
    const page = await open('/new'); await demo(page);
    const home = page.url();
    await page.getByText('Scripted demo').waitFor({ timeout: 15_000 });
    await page.getByRole('button', { name: /step 6: These seats are tiny/ }).first().waitFor({ timeout: 40_000 });
    await check(page, 'live test'); await shot(page, 'live');
    await page.getByRole('button', { name: /^Omar/ }).click();
    await page.getByAltText(/^Omar’s page at step/).waitFor(); expect(await page.locator('.screen .tag').allInnerTexts()).toEqual(['Omar']); await shot(page, 'live-omar');
    await page.reload(); await page.getByRole('button', { name: /^Omar/ }).waitFor({ timeout: 10_000 });
    await page.getByRole('heading', { name: '3 of 5 testers finished. Rosa and Aarav got stuck.' }).waitFor({ timeout: 90_000 });
    await page.getByText('5 problems found.').waitFor({ timeout: 40_000 }); await page.getByText('not a real result').waitFor();
    await check(page, 'finished'); await shot(page, 'end');

    await page.getByRole('link', { name: 'See the report' }).click();
    await page.getByRole('heading', { name: '5 problems, worst first' }).waitFor();
    await page.waitForTimeout(1500); await check(page, 'report'); await shot(page, 'report');
    const links = await page.getByRole('link', { name: /^See the fix for/ }).evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href));
    expect(links).toHaveLength(5);
    for (const [i, link] of links.entries()) {
      await page.goto(link);
      const steps = page.getByRole('group', { name: 'The steps that prove it' }).getByRole('button'); await steps.first().waitFor();
      for (const button of await steps.all()) {
        await button.click(); const [who, n] = (await button.innerText()).split(', step ');
        await page.getByAltText(new RegExp(`^${who}’s page at step ${n}:`)).waitFor();
        expect(await page.getByRole('link', { name: 'Open this step in the replay' }).getAttribute('href')).toContain(`tester=${who!.toLowerCase()}&step=${n}`);
      }
      const said = (await page.locator('blockquote').innerText()).slice(1, -1), n = (await steps.last().innerText()).split('step ')[1];
      if (i < 2) { await page.waitForTimeout(500); await check(page, `problem ${i + 1}`); await shot(page, `problem-${i + 1}`); await page.locator('.bas').scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.frameLocator('.bas iframe >> nth=1').getByText(i ? 'Continue' : 'Seats E4 and E5 chosen').waitFor(); await shot(page, `live-sketch-${i + 1}`); }
      await page.getByRole('link', { name: 'Open this step in the replay' }).click();
      await page.getByAltText(new RegExp(`Step ${n}: `)).waitFor();
      expect(await page.locator('.bub').innerText()).toBe(said);
    }
    await page.goto(`${home}/replay`);
    for (const name of ['Path', 'Clicks', 'Waiting', 'Replay']) { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(500); await check(page, `replay ${name}`); await shot(page, `replay-${name}`); }
    await page.getByRole('button', { name: 'Omar', exact: true }).click(); await page.getByAltText(/^Omar’s page/).waitFor(); await page.waitForTimeout(600); await shot(page, 'replay-omar');
    await page.setViewportSize({ width: 390, height: 844 });
    for (const [name, path] of [['report', '/report'], ['problem', '/problem/1'], ['replay', '/replay'], ['live', '']]) { await page.goto(home + path); await page.locator('img').first().waitFor({ state: 'attached' }); await page.waitForTimeout(900); expect(await page.locator('h1, h2, h3, .btn').evaluateAll((all) => all.filter((e) => e.clientWidth > 1 && e.clientWidth < 80).map((e) => e.textContent)), 'squashed').toEqual([]); await check(page, `${name} on a phone`); await shot(page, `phone-${name}`); }
    await page.setViewportSize({ width: 1024, height: 768 });
    for (const [name, path] of [['report', '/report'], ['problem', '/problem/1'], ['replay', '/replay']]) { await page.goto(home + path); await page.locator('img').first().waitFor(); await page.waitForTimeout(700); await check(page, `${name} at 1024`); await shot(page, `tablet-${name}`); }
    for (const path of ['', '/report', '/problem/1', '/replay']) { const stranger = await open('/new'); await stranger.goto(home + path); await stranger.getByRole('heading', { name: 'No test here' }).waitFor({ timeout: 10_000 }); await stranger.context().close(); }
  }, 240_000);

  it('keeps, shares, compares, moves and deletes your tests', async () => {
    // A guest with their own default testers and two saved tests
    const page = await open('/new'); const c = page.context(); await c.grantPermissions(['clipboard-read', 'clipboard-write']);
    const wide = async (name: string) => { for (const [size, width, height] of [['', 1440, 900], ['tablet-', 1024, 768], ['phone-', 390, 844]] as const) { await page.setViewportSize({ width, height }); await page.waitForTimeout(500); await check(page, size + name); await shot(page, `${size}${name}`); } await page.setViewportSize({ width: 1440, height: 900 }); };
    await page.goto(`${site}/settings`); await page.getByRole('checkbox', { name: 'Mei' }).click(); await page.getByText('Saved', { exact: true }).waitFor();
    await page.goto(`${site}/new`); await page.getByText('2 testers going in').waitFor();
    const uid = await page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.endsWith('-auth-token'))![1]).user.id as string);
    // Two saved tests, put straight into the database so this test doesn't wait in the queue. How the worker compares is tested in worker-accounts.
    const picture = await page.screenshot(), sql = async <T = { id: string }>(q: string, v: unknown[]) => (await s.db.query<T>(q, v)).rows[0]!;
    const save = async (day: number, before: string | null) => {
      const { id } = await sql("insert into public.tests (owner, kind, link, task, report, compared_with, created_at) values ($1, 'demo', 'Palm Cinema practice site', 'Book two tickets', 'ready', $2, now() - $3 * interval '1 day') returning id", [uid, before, day]);
      let place = 0;
      for (const [tester, status, title] of [['rosa', before ? 'finished' : 'stuck', 'A chosen seat looks free'], ['lena', 'finished', 'Concession is not explained'], ...(before ? [] : [['omar', 'finished', 'Continue is easy to miss']])] as const) {
        const run = await sql('insert into public.tester_runs (test_id, tester, status, reason, looking_at, started_at, ended_at) values ($1, $2, $3, $4, 1, now() - interval \'40 seconds\', now()) returning id', [id, tester === 'omar' ? 'mei' : tester, status, status === 'stuck' ? 'stuck' : 'final_step']);
        await s.db.query("insert into public.steps (test_id, run_id, n, thought, mood, did, x, y, page_changed, page_url, seconds) values ($1, $2, 1, 'Is this one mine?', 'unsure', 'clicked \"Seat E4\"', 300, 200, false, 'Palm Cinema practice site', 12)", [id, run.id]);
        const problem = await sql("insert into public.problems (test_id, run_id, title, why, seriousness, steps) values ($1, $2, $3, 'w', 'medium', '{1}') returning id", [id, run.id, title]);
        const old = before ? (await sql<{ id: string }>('select id from public.findings where test_id = $1 and title = $2', [before, title])).id : null;
        await s.db.query("insert into public.findings (test_id, place, title, why, seriousness, fix, problems, same_as) values ($1, $2, $3, 'People stop here.', 'medium', 'Say it in words.', array[$4::bigint], $5)", [id, ++place, title, problem.id, old]);
        const file = `${id}/${run.id}/step-01.png`; s.files.set(file, picture); await s.db.query("insert into storage.objects values ('screenshots', $1)", [file]);
      }
      return id;
    };
    const first = await save(12, null), second = await save(0, first);
    await page.goto(`${site}/tests`); await page.getByText('1 fewer').waitFor(); await page.getByText('First test').waitFor(); await page.getByText('Only saved in this browser.').waitFor();
    await page.getByText('1 not seen this time').waitFor(); await page.getByText('Not seen isn’t the same as fixed.').waitFor(); await page.locator('.th img').nth(1).waitFor(); await wide('tests');

    // Share it, read it as a stranger, switch it off
    await page.getByRole('link', { name: /1 fewer/ }).click(); await page.getByRole('heading', { name: 'Before and after' }).waitFor();
    await page.getByRole('button', { name: 'Copy share link' }).click(); await page.getByText('Link copied').waitFor(); await wide('report-shared');
    const link = await page.evaluate(() => navigator.clipboard.readText()); expect(link).toMatch(/\/shared\/[0-9a-f]{64}$/);
    const stranger = await open('/'); await stranger.goto(link); await stranger.getByRole('heading', { name: /problems, worst first/ }).waitFor(); await stranger.locator('.crop img').first().waitFor();
    for (const button of ['Copy share link', 'Run the demo again']) expect(await stranger.getByRole('button', { name: button }).count()).toBe(0);
    expect(await stranger.getByRole('heading', { name: 'Before and after' }).count()).toBe(0); // the earlier test wasn't shared
    await stranger.getByRole('link', { name: /^See the fix/ }).first().click(); await stranger.waitForURL(/problem/); await stranger.getByRole('group', { name: 'The steps that prove it' }).waitFor(); await stranger.getByAltText(/page at step/).first().waitFor();
    await stranger.goto(`${site}/tests`); await stranger.getByRole('heading', { name: 'No tests yet' }).waitFor(); await stranger.goto(`${site}/test/${first}/report`); await stranger.getByRole('heading', { name: 'No test here' }).waitFor();
    await page.getByRole('button', { name: 'Switch it off' }).click(); await page.getByText('The link is off').waitFor();
    await stranger.goto(link); await stranger.getByRole('heading', { name: 'This link is off' }).waitFor(); await stranger.goto(`${site}/test/${second}/report`); await stranger.getByRole('heading', { name: 'No test here' }).waitFor(); await stranger.context().close();

    // Sign in: a no changes nothing, a yes brings the tests along
    s.state.sayNo = true; await page.goto(`${site}/tests`); await page.getByRole('link', { name: 'Sign in to keep them' }).click();
    await page.getByRole('button', { name: 'Continue with GitHub' }).click(); await page.getByRole('heading', { name: 'That didn’t work' }).waitFor(); await wide('sign-in-failed');
    await page.goto(`${site}/tests`); await page.getByText('1 fewer').waitFor(); s.state.sayNo = false;
    await page.goto(`${site}/sign-in`); await page.getByText('The tests you ran here come with you.').waitFor(); await wide('sign-in'); await page.getByRole('button', { name: 'Continue with GitHub' }).press('Enter');
    await page.waitForURL(/\/tests$/); await page.getByText('1 fewer').waitFor(); expect(await page.getByText('Only saved in this browser.').count()).toBe(0);
    expect((await s.db.query('select 1 from auth.users where id = $1', [uid])).rows).toHaveLength(0); // the guest is gone, the tests are not
    // Signing in elsewhere shows the same tests, and signing out hides them
    const phone = await open('/sign-in', { width: 390, height: 844 }); await phone.getByRole('button', { name: 'Continue with GitHub' }).click(); await phone.getByText('1 fewer').waitFor();
    await phone.getByText('Menu').click(); await shot(phone, 'live-menu'); await check(phone, 'menu'); await phone.getByRole('navigation', { name: 'Menu' }).getByRole('link', { name: 'Settings' }).click(); await phone.getByText('sam@example.com').waitFor();
    await phone.getByRole('button', { name: 'Sign out' }).click(); await phone.waitForURL(`${site}/`); await phone.goto(`${site}/tests`); await phone.getByRole('heading', { name: 'No tests yet' }).waitFor(); await phone.context().close();

    // Delete it all, with only a keyboard
    await page.goto(`${site}/settings`); await page.getByText('Sam Reed').waitFor(); expect(await page.getByRole('checkbox', { name: 'Mei' }).getAttribute('aria-checked')).toBe('true');
    await page.getByRole('button', { name: 'Delete my data' }).press('Enter'); await page.getByText('Delete 2 tests and your account?').waitFor(); await wide('settings');
    expect(await page.evaluate(() => document.activeElement?.textContent)).toBe('Keep my data'); await page.keyboard.press('Enter'); await page.getByRole('button', { name: 'Delete my data' }).press('Enter');
    await page.getByRole('button', { name: 'Yes, delete it all' }).press('Enter'); await page.getByText('Your data is deleted.').waitFor();
    for (const [table, column, id] of [['public.tests', 'id', first], ['public.tests', 'id', second], ['public.steps', 'test_id', second], ['auth.users', 'id', s.state.account]]) expect((await s.db.query(`select 1 from ${table} where ${column} = $1`, [id])).rows, table).toHaveLength(0);
    await cleanUp(createClient(s.url, testKeys.secret, { auth: { persistSession: false } })); expect([...s.files.keys()].filter((f) => f.startsWith(first) || f.startsWith(second))).toEqual([]);
    await c.close();
  }, 240_000);

  it('says so when you had your tests for today', async () => {
    const page = await open('/settings'); await page.getByRole('checkbox', { name: 'Omar' }).click(); await page.getByText('Saved', { exact: true }).waitFor();
    const uid = await page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => k.endsWith('-auth-token'))![1]).user.id as string);
    await s.db.query("insert into public.tests (owner, kind, link, task, report, created_at) select $1, 'practice', 'x', 'Book tickets', 'ready', now() - interval '20 hours 10 minutes' from generate_series(1, 3)", [uid]);
    await page.goto(`${site}/new`); await page.getByRole('button', { name: 'Use our practice site' }).click(); await page.getByRole('button', { name: 'Send in the testers' }).click();
    await page.getByText('That’s your 3 tests for today. Try again in 4 hours.').waitFor(); await check(page, 'daily limit'); await page.context().close();
  }, 60_000);

  it('says plainly when the AI allowance for today is gone', async () => {
    const page = await open('/new'); await page.getByRole('button', { name: 'Use our practice site' }).click();
    await page.getByRole('checkbox', { name: /Rosa/ }).focus(); await page.keyboard.press('Space');
    await page.getByRole('button', { name: 'Send in the testers' }).click(); await page.waitForURL(/\/test\//);
    await page.getByRole('heading', { name: 'Out of AI for today.' }).waitFor({ timeout: 40_000 });
    await page.getByRole('link', { name: 'See the report' }).waitFor({ timeout: 40_000 });
    const card = await page.locator('.end p').innerText();
    expect(card).toContain('Try again in about 16 hours.'); expect(card).not.toContain('0 problems');
    await check(page, 'out of AI'); await shot(page, 'live-no-ai');
    await page.getByRole('link', { name: 'See the report' }).click(); await page.getByRole('heading', { name: 'Out of AI for today.' }).waitFor(); await page.getByRole('heading', { name: 'No result yet' }).waitFor(); await check(page, 'report without AI'); await shot(page, 'report-no-ai');
  }, 100_000);

  it('pauses, plays and stops with only a keyboard, on a phone', async () => {
    const page = await open('/new', { width: 390, height: 844 }); await demo(page);
    const press = async (name: string) => { const b = page.getByRole('button', { name, exact: true }); await b.waitFor({ timeout: 20_000 }); await b.focus(); await page.keyboard.press('Enter'); };
    await page.getByRole('complementary').getByText(aThought).first().waitFor({ timeout: 70_000 });
    await press('Pause');
    await page.getByRole('button', { name: 'Play', exact: true }).waitFor({ timeout: 10_000 });
    const time = await page.getByRole('timer').textContent(); await page.waitForTimeout(2500);
    expect(await page.getByRole('timer').textContent()).toBe(time);
    await check(page, 'live on a phone'); await shot(page, 'phone-live');
    await press('Play'); await page.getByRole('button', { name: 'Pause', exact: true }).waitFor({ timeout: 10_000 });
    await press('Stop'); await page.getByRole('heading', { name: 'Stop the test?' }).waitFor(); await shot(page, 'phone-stop');
    await press('Stop it'); await page.getByRole('heading', { name: 'You stopped the test.' }).waitFor({ timeout: 15_000 });
    await check(page, 'stopped on a phone'); await shot(page, 'phone-stopped');
  }, 150_000);

  it('says so when you go offline, and catches up after', async () => {
    const page = await open('/new'); await demo(page);
    await page.getByText(aThought).first().waitFor({ timeout: 70_000 });
    await page.context().setOffline(true);
    await page.getByText('You’re offline.').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(3000); await page.context().setOffline(false);
    await page.getByText('You’re offline.').waitFor({ state: 'detached', timeout: 10_000 });
    await page.getByRole('button', { name: 'Stop', exact: true }).click(); await page.getByRole('button', { name: 'Stop it' }).click();
    await page.getByRole('link', { name: 'See the report' }).waitFor({ timeout: 25_000 });
    // Testers who were already done keep their result. The ones you stopped don't count.
    const title = await page.locator('.end h2').innerText(), line = await page.locator('.end p').innerText(); console.log(`offline test ended with: ${title} | ${line}`);
    expect(title).toMatch(/^You stopped the test\.$|got stuck|finished/); expect(line).toMatch(/cut short, so (it doesn’t|they don’t) count/);
    const rows = (await page.locator('.side .row').allInnerTexts()).filter((r) => r.includes('You stopped the test'));
    expect(rows.length).toBeGreaterThan(0); expect(rows.join()).not.toContain('Calm'); // a visit that was cut short has no mood
  }, 150_000);
});

// On its own, after the others, so its demo doesn't take a worker from them
describe('with every worker off', () => {
  it('offers the sample', async () => {
    const page = await open('/new', { still: true });
    // Show this visitor what they would see if nobody picked up their test
    await page.route('**/rest/v1/steps?**', (r) => r.fulfill({ json: [] }));
    await page.route('**/rest/v1/tester_runs?**', async (r) => { const answer = await r.fetch(), rows = await answer.json(); await r.fulfill({ response: answer, json: Array.isArray(rows) ? rows.map((x) => ({ ...x, status: 'waiting', looking_at: 0 })) : rows }); });
    await demo(page);
    await page.getByText('The testers are busy or offline.').waitFor({ timeout: 20_000 });
    for (const [width, height] of [[1440, 900], [390, 844]] as const) { await page.setViewportSize({ width, height }); await check(page, `no worker at ${width}`); await shot(page, `no-worker-${width}`); }
    await page.getByRole('link', { name: 'Watch the sample' }).click();
    await page.getByText('Scripted recording').waitFor();
  }, 60_000);
});
