// The real website in a real browser, with the real worker, against the stand-in Supabase. Run: npm run test:web
// It uses the scripted demo, so it is free and never talks to Gemini.
import { spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import { chromium, type Browser, type Page } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { must } from '../../src/data/must.ts';
import type { RunRow } from '../../src/data/types.ts';
import { doRun } from '../../src/worker/do-run.ts';
import { startFakeSupabase, testKeys } from '../support/fake-supabase.ts';

const site = 'http://localhost:3101', shots = process.env.SHOTS; // SHOTS=<folder> also saves pictures
let s: Awaited<ReturnType<typeof startFakeSupabase>>, web: ChildProcess, browser: Browser, axe: string, working = true;
const loops: Promise<void>[] = [], crashes: string[] = [];

beforeAll(async () => {
  s = await startFakeSupabase(4200);
  web = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-H', 'localhost', '-p', '3101'], { env: { ...process.env, NEXT_DIST_DIR: '.next-test' }, stdio: 'ignore' });
  for (let i = 0; i < 100; i++) { if (await fetch(site).then((r) => r.ok, () => false)) break; await new Promise((d) => setTimeout(d, 200)); }
  browser = await chromium.launch();
  axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  const db = createClient(s.url, testKeys.secret, { auth: { persistSession: false } });
  for (let i = 0; i < 3; i++) loops.push((async () => { // three workers, so the tests don't queue behind each other
    while (working) {
      const [run] = await must<RunRow[]>(db.rpc('take_next_run')).catch(() => []);
      if (run) await doRun(run, { db, model: 'none', headless: true, thinkMs: 1200 }).catch(() => {}); else await new Promise((d) => setTimeout(d, 300));
    }
  })());
}, 60_000);
afterAll(async () => { working = false; await Promise.all(loops); await browser.close(); web.kill(); await s.close(); expect(crashes, 'errors in the page').toEqual([]); }, 60_000);

const open = async (path: string, o: { width?: number; height?: number; still?: boolean } = {}) => {
  const c = await browser.newContext({ viewport: { width: o.width ?? 1440, height: o.height ?? 900 }, reducedMotion: o.still ? 'reduce' : 'no-preference' });
  const page = await c.newPage(); page.on('pageerror', (e) => crashes.push(e.message)); await page.goto(site + path); return page;
};
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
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
      for (const path of ['/', '/new', '/nothing-here']) { const page = await open(path, { width, height, still: true }); await check(page, `${path} at ${width}`); await shot(page, `page-${width}-${path.slice(1) || 'home'}`); await page.context().close(); }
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

  it('shows a whole demo live, keeps it after a refresh, and hides it from strangers', async () => {
    const page = await open('/'); await page.getByRole('button', { name: 'Watch a sample test' }).click(); await page.waitForURL(/\/test\//);
    await page.getByText('Scripted demo').waitFor({ timeout: 15_000 });
    await page.getByRole('button', { name: /step 3: I don't know what/ }).first().waitFor({ timeout: 20_000 });
    await check(page, 'live test'); await shot(page, 'live');
    await page.reload();
    await page.getByRole('button', { name: /step 3: I don't know what/ }).first().waitFor({ timeout: 10_000 });
    await page.getByRole('heading', { name: 'Lena finished' }).waitFor({ timeout: 30_000 });
    await page.getByText('2 problems found.').waitFor(); await page.getByText('not a real result').waitFor();
    await check(page, 'finished'); await shot(page, 'end');
    await page.getByRole('button', { name: /step 5: Scripted: seats/ }).first().click();
    await page.getByAltText('The page at step 5').waitFor();
    await page.waitForTimeout(800); await shot(page, 'look-back');
    const stranger = await open('/new'); await stranger.goto(page.url());
    await stranger.getByRole('heading', { name: 'No test here' }).waitFor({ timeout: 10_000 });
  }, 90_000);

  it('pauses, plays and stops with only a keyboard, on a phone', async () => {
    const page = await open('/new', { width: 390, height: 844 }); await demo(page);
    const press = async (name: string) => { const b = page.getByRole('button', { name, exact: true }); await b.waitFor({ timeout: 20_000 }); await b.focus(); await page.keyboard.press('Enter'); };
    await page.getByRole('complementary').getByText('I will pick Friday the 8th.').waitFor({ timeout: 20_000 });
    await press('Pause');
    await page.getByText('Paused').waitFor({ timeout: 10_000 });
    const time = await page.getByRole('timer').textContent(); await page.waitForTimeout(2500);
    expect(await page.getByRole('timer').textContent()).toBe(time);
    await check(page, 'live on a phone'); await shot(page, 'phone-live');
    await press('Play'); await page.getByText('Paused').waitFor({ state: 'detached', timeout: 10_000 });
    await press('Stop'); await page.getByRole('heading', { name: 'Stop the test?' }).waitFor(); await shot(page, 'phone-stop');
    await press('Stop it'); await page.getByRole('heading', { name: 'You stopped the test' }).waitFor({ timeout: 15_000 });
    await check(page, 'stopped on a phone'); await shot(page, 'phone-stopped');
  }, 90_000);

  it('says so when you go offline, and catches up after', async () => {
    const page = await open('/new'); await demo(page);
    await page.getByText('I will pick Friday the 8th.').first().waitFor({ timeout: 20_000 });
    await page.context().setOffline(true);
    await page.getByText('You’re offline.').waitFor({ timeout: 10_000 });
    await page.waitForTimeout(3000); await page.context().setOffline(false);
    await page.getByText('You’re offline.').waitFor({ state: 'detached', timeout: 10_000 });
    await page.getByRole('heading', { name: 'Lena finished' }).waitFor({ timeout: 40_000 });
  }, 90_000);
});
