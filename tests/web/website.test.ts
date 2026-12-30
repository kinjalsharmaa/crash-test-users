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
import { doReport } from '../../src/worker/do-report.ts';
import { doRun } from '../../src/worker/do-run.ts';
import { startFakeSupabase, testKeys } from '../support/fake-supabase.ts';

const site = 'http://localhost:3101', shots = process.env.SHOTS; // SHOTS=<folder> also saves pictures
let s: Awaited<ReturnType<typeof startFakeSupabase>>, web: ChildProcess, browser: Browser, axe: string, working = true;
const noneLeft = () => ({ ...createFakeAI([]), nextStep: async () => { throw Object.assign(new AIError('Today’s allowance is used up. Try again in about 16 hours.'), { usedUp: true }); } }); // only non-demo tests get this AI
const loops: Promise<void>[] = [], crashes: string[] = [];

beforeAll(async () => {
  s = await startFakeSupabase(4200);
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
  const page = await c.newPage(); page.on('pageerror', (e) => crashes.push(e.message)); await page.goto(site + path); return page;
};
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: !name.startsWith('live') }); };
const check = async (page: Page, name: string) => {
  await page.waitForTimeout(400); // let the stamp-in motion finish
  await page.evaluate(axe);
  const bad = await page.evaluate(async () => (await (window as any).axe.run()).violations.map((v: any) => `${v.id}: ${v.nodes[0].html.slice(0, 140)}`));
  expect(bad, name).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
};
const demo = async (page: Page) => { await page.getByRole('button', { name: 'Watch the scripted demo' }).click(); await page.waitForURL(/\/test\//); };

describe.concurrent('the website', () => {
  it('has pages anyone can use, on a laptop, tablet and phone', async () => {
    await Promise.all([[1440, 900], [1024, 768], [390, 844]].map(async ([width, height]) => {
      for (const path of ['/', '/new', '/testers', '/testers/aarav', '/nothing-here']) { const page = await open(path, { width, height, still: true }); await check(page, `${path} at ${width}`); await shot(page, `page-${width}-${path.slice(1).replace('/', '-') || 'home'}`); await page.context().close(); }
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
    const page = await open('/'); await page.getByRole('button', { name: 'Watch a sample test' }).click(); await page.waitForURL(/\/test\//);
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
    await page.getByRole('complementary').getByText(/Friday the 8th/).waitFor({ timeout: 70_000 });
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
    await page.getByText(/Friday the 8th/).first().waitFor({ timeout: 70_000 });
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
