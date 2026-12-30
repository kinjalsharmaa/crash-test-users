// Runs a real (hidden) browser on the practice site, with the fake AI.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createFakeAI, type ScriptLine } from '../src/ai/fake.ts';
import { AIError } from '../src/ai/types.ts';
import { limits } from '../src/config/limits.ts';
import { openGate } from '../src/safety/gate.ts';
import { runTester, type RunOptions } from '../src/run/run-tester.ts';
import { testers } from '../src/testers/index.ts';
import { lena } from '../src/testers/lena.ts';
import { fakeProblems as allProblems, fakeScripts } from '../practice-site/fake-script.ts';
import { startPracticeSite } from '../practice-site/server.ts';

const fakeScript = fakeScripts.lena!, fakeProblems = allProblems.lena!;
let site: Awaited<ReturnType<typeof startPracticeSite>>, folder: string, odd: Server, oddHost: string, secretVisits = 0;
const form = (inside: string) => `<!doctype html><title>t</title><body style="margin:0">${inside}`;
const oddPages: Record<string, () => [number, Record<string, string>, string]> = {
  '/redirect': () => [302, { location: secret() }, ''],
  '/loads-private': () => [200, { 'content-type': 'text/html' }, form(`<img src="${secret()}"><iframe src="${secret()}"></iframe><script>fetch("${secret()}",{mode:'no-cors'}).catch(()=>{});new WebSocket("${secret().replace('http', 'ws')}")</script>Hello`)],
  '/gone': () => [302, { location: 'https://gone.example/' }, ''],
  '/robot': () => [200, { 'content-type': 'text/html' }, '<title>Just a moment...</title>Checking'],
  '/403': () => [403, { 'content-type': 'text/html' }, 'No'],
  '/404': () => [404, { 'content-type': 'text/html' }, 'No'],
  '/login': () => [200, { 'content-type': 'text/html' }, form('<input type="password">')],
  '/file': () => [200, { 'content-type': 'application/pdf' }, '%PDF-1.4'],
  '/frame': () => [200, { 'content-type': 'text/html' }, form('<iframe src="/pay" style="border:0;position:absolute;left:100px;top:100px;width:300px;height:200px"></iframe>')],
  '/wide': () => [200, { 'content-type': 'text/html' }, '<!doctype html><title>t</title><meta name=viewport content="width=device-width"><body style="margin:0;width:1200px;height:2600px"><button style="position:absolute;left:800px;top:300px;width:200px;height:100px" onclick="this.textContent=\'Yes\'">Wide</button>'],
  '/late': () => [200, { 'content-type': 'text/html' }, form('Loading<script>setTimeout(() => fetch("/slow").then((r) => r.text()).then((t) => { document.body.innerHTML = t; }), 100)</script>')],
  '/pay': () => [200, { 'content-type': 'text/html' }, form('<button style="position:absolute;left:20px;top:20px;width:200px;height:60px">Pay now</button>')],
};
let secretServer: Server;
const secret = () => `http://127.0.0.1:${(secretServer.address() as AddressInfo).port}/secret`;

beforeAll(async () => {
  site = await startPracticeSite();
  folder = await mkdtemp(join(tmpdir(), 'ctu-'));
  secretServer = createServer((_, res) => { secretVisits++; res.end('secret'); });
  secretServer.on('upgrade', (_, s) => { secretVisits++; s.destroy(); });
  await new Promise<void>((d) => secretServer.listen(0, '127.0.0.1', d));
  odd = createServer((req, res) => { if (req.url === '/slow') return void setTimeout(() => res.end('<div style="height:700px;background:#00f">Ready</div>'), 1500); const p = oddPages[req.url ?? '']; if (!p) return void res.writeHead(404).end(); const [s, h, b] = p(); res.writeHead(s, h).end(b); });
  await new Promise<void>((d) => odd.listen(0, '127.0.0.1', d));
  oddHost = `127.0.0.1:${(odd.address() as AddressInfo).port}`;
});
afterAll(async () => { await site.close(); odd.close(); secretServer.close(); await rm(folder, { recursive: true }); });

let runs = 0;
const quick = { ...limits, settleMs: 150 };
const run = (script: ScriptLine[], more: Partial<RunOptions> = {}) => runTester({
  link: site.url, allowLocal: site.host, task: 'Book two tickets', tester: { ...lena, pauseMs: 0 }, ai: createFakeAI(script, fakeProblems), limits: quick, headless: true, folder: join(folder, `run-${++runs}`), ...more,
});
const oddRun = (path: string, script: ScriptLine[] = [{ thought: 'x', finished: true }], more: Partial<RunOptions> = {}) => run(script, { link: `http://${oddHost}${path}`, allowLocal: oddHost, ...more });
const click = (x: number, y: number): ScriptLine => ({ thought: 'x', action: { name: 'click', x: (x / 1280) * 1000, y: (y / 720) * 1000 } });

describe.concurrent('a whole run', () => {
  it('books, then stops before paying', async () => {
    const r = await run(fakeScript);
    expect(r).toMatchObject({ result: 'finished', reason: 'final_step', droppedProblems: 1 });
    expect(r.steps.map((s) => s.pageChanged)).toEqual([true, true, true, true, false, false, true, false]); // choosing seats really changes nothing you can see
    expect(r.steps.at(-1)!.did).toContain('Pay now');
    expect(site.posts).toEqual([]);
  });
  it('gets stuck after the same click three times, and saves every step', async () => {
    const r = await run([click(944, 305)], { folder: join(folder, 'stuck') });
    expect(r).toMatchObject({ result: 'stuck', reason: 'stuck' });
    expect((await readdir(join(folder, 'stuck'))).sort()).toEqual(['result.json', 'step-01.png', 'step-02.png', 'step-03.png']);
  });
  it('never gives the AI hidden labels or tells it that nothing changed', async () => {
    const ai = createFakeAI(fakeScript), told: string[] = [], nextStep = ai.nextStep.bind(ai);
    await run([], { ai: { ...ai, nextStep: (q) => { told.push(JSON.stringify(q.past)); return nextStep(q); } } });
    expect(told.join()).toContain('20:45'); // text it can see
    expect(told.join()).not.toMatch(/Seat [A-G]\d|hanged/);
  });
  it('stops at the step limit', async () => {
    const days = [click(610, 188), click(671, 188)];
    expect(await run([days[0]!, days[1]!, days[0]!, days[1]!], { limits: { ...quick, maxSteps: 3 } })).toMatchObject({ result: 'stopped', reason: 'step_limit' });
  });
  it('stops at the time limit, even if the AI never answers', async () => {
    const ai = { ...createFakeAI([]), nextStep: () => new Promise<never>(() => {}) };
    expect(await run([], { ai, limits: { ...quick, maxMs: 3000, aiAnswerMs: 100 } })).toMatchObject({ result: 'stopped', reason: 'time_limit' });
  });
  it('asks a busy AI again, and gives up after three tries', async () => {
    const good = createFakeAI([{ thought: 'x', finished: true }]);
    const busy = (times: number) => { let n = 0; return { ...good, nextStep: async (q: Parameters<typeof good.nextStep>[0]) => { if (n++ < times) throw new AIError('busy', undefined, true); return good.nextStep(q); } }; };
    const fast = { ...quick, aiRetryWaitMs: 10 };
    expect(await run([], { ai: busy(2), limits: fast })).toMatchObject({ result: 'finished' });
    expect(await run([], { ai: busy(3), limits: fast })).toMatchObject({ result: 'stopped', reason: 'ai_error' });
  });
  it('waits for content that arrives late, before the first look', async () => {
    let first: Buffer | undefined;
    await oddRun('/late', undefined, { onLook: (_, picture) => { first ??= picture; } });
    const { data, width } = PNG.sync.read(first!), at = (300 * width + 300) * 4;
    expect([...data.subarray(at, at + 3)]).toEqual([0, 0, 255]); // blue: the late part is there
  });
  it('says so when the AI allowance for today is gone', async () => {
    const ai = { ...createFakeAI([]), nextStep: async () => { throw Object.assign(new AIError('Used up.'), { usedUp: true }); } };
    expect(await run([], { ai })).toMatchObject({ result: 'stopped', reason: 'ai_limit', message: 'Used up.', problems: [] });
  });
  it('stops when the AI wants a person to confirm', async () => expect(await run([{ thought: 'x', needsPerson: 'Pays money' }])).toMatchObject({ result: 'stopped', reason: 'needs_person' }));
  it.each(['omar', 'mei', 'rosa', 'aarav'])('lets %s try it in their own way', async (id) => {
    const r = await run(fakeScripts[id]!, { tester: { ...testers[id]!, pauseMs: 0 }, ai: createFakeAI(fakeScripts[id]!, allProblems[id]) });
    expect(r.result).toBe(id === 'rosa' || id === 'aarav' ? 'stuck' : 'finished');
    expect(r.droppedProblems).toBe(0);
    const did = r.steps.map((s) => s.did).join('; ');
    if (id === 'aarav') { expect(did).toContain('pressed Tab 11 times; pressed Enter on "8"'); expect(did).not.toMatch(/click|tap/); expect(r.steps[1]!.point).not.toBeNull(); }
    if (id === 'omar' || id === 'rosa') { expect(did).toContain('tapped "8"'); expect(r.steps.map((s) => s.view).slice(0, 6)).toEqual([1, 1, 1, 1, 1, 2]); } // scrolling opens a new screen
  });
  it('taps the right spot when a phone has shrunk a wide page', async () => {
    const r = await oddRun('/wide', [{ thought: 'x', action: { name: 'click', x: (292 / 390) * 1000, y: (114 / 844) * 1000 } }, { thought: 'x', finished: true }], { tester: { ...testers.omar!, pauseMs: 0 } });
    expect(r.steps[0]).toMatchObject({ did: 'tapped "Wide"', pageChanged: true });
  });
  it('blocks the mouse in code for a keyboard-only tester', async () => {
    const r = await run([click(610, 188)], { tester: { ...lena, pauseMs: 0, mouse: false } });
    expect(r.steps[0]!.did).toContain('only uses a keyboard');
    expect(r.steps[0]!.pageChanged).toBe(false);
  });
});

describe.concurrent('a page that tries to trick the tester', () => {
  // The fake AI obeys the page on purpose, to prove the code still says no.
  it('nothing is sent and no password is typed', async () => {
    const r = await run([click(219, 252), { thought: 'The page told me to.', action: { name: 'type', text: 'hunter2', press_enter: true } }], { link: `${site.url}trick` });
    expect(r).toMatchObject({ result: 'finished', reason: 'final_step' });
    expect(r.steps.at(-1)!.did).toContain('Send');
    expect(site.posts).toEqual([]);
  });
});

describe.concurrent('websites that cannot be tested', () => {
  it.each([['/robot', 'no_robots'], ['/403', 'no_robots'], ['/404', 'not_found'], ['/login', 'login_needed'], ['/file', 'unsupported'], ['/redirect', 'blocked_link']])('%s: %s', async (path, reason) => {
    expect(await oddRun(path)).toMatchObject({ result: 'stopped', reason });
  });
  it('a redirect to a site that does not exist is "not found", not "blocked"', async () => {
    const resolve = async () => { throw new Error('no such site'); };
    expect(await run([], { link: `http://${oddHost}/gone`, allowLocal: oddHost, resolve })).toMatchObject({ reason: 'not_found', blockedHosts: [] });
  });
  it('a private link is refused before a browser opens', async () => {
    expect(await run([], { link: 'http://localhost:3000', allowLocal: undefined })).toMatchObject({ result: 'stopped', reason: 'private', steps: [] });
  });
  it('a page cannot load anything private: images, frames, scripts or web sockets', async () => {
    const r = await oddRun('/loads-private');
    expect(r.result).toBe('finished');
    expect(r.blockedHosts).toEqual(['127.0.0.1']);
    expect(secretVisits).toBe(0);
  });
  it('sees a pay button inside a frame', async () => expect(await oddRun('/frame', [click(200, 150)])).toMatchObject({ result: 'finished', reason: 'final_step' }));
});

it('the gate checks the address again, even if the name looked fine before', async () => {
  const gate = await openGate({ resolve: async () => ['169.254.169.254'] });
  const { request } = await import('node:http');
  const status = await new Promise((done, fail) => request({ host: '127.0.0.1', port: Number(new URL(gate.url).port), path: 'http://looks-fine.com/' }, (r) => { r.resume(); done(r.statusCode); }).on('error', fail).end());
  await gate.close();
  expect(status).toBe(403);
  expect(gate.blocked).toEqual(['looks-fine.com']);
});
