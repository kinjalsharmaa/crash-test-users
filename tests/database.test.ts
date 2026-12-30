import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDatabase, type TestDatabase } from './support/database.ts';

let d: TestDatabase, me: string, stranger: string;
beforeAll(async () => { d = await startDatabase(); }, 60_000);
afterAll(() => d.close());
beforeEach(async () => { await d.db.exec('truncate public.tests cascade'); me = await d.addUser(); stranger = await d.addUser(); });

const start = (uid: string | null, permission = true, who = ['lena']) => d.as<{ id: string }>(uid ? 'authenticated' : 'anon', uid, "select public.start_test('site', 'https://example.com', 'Find the prices', $1, $2) as id", [permission, who]).then((r) => r[0]!.id);
const take = () => d.as<{ id: string; test_id: string }>('service_role', null, 'select * from public.take_next_run()');
const run = async () => (await d.db.query<Record<string, unknown>>('select * from public.tester_runs')).rows[0]!;
const ask = (uid: string, test: string, wanted: string) => d.as('authenticated', uid, 'select public.ask_testers($1, $2)', [test, wanted]);

describe('privacy', () => {
  it('shows a test only to the person who started it', async () => {
    const test = await start(me);
    const [r] = await take();
    await d.as('service_role', null, "insert into public.steps (test_id, run_id, n, thought, mood, did, page_changed, page_url, seconds) values ($1, $2, 1, 'Hm', 'calm', 'clicked', true, 'x', 1)", [test, r!.id]);
    await d.as('service_role', null, "insert into public.problems (test_id, run_id, title, why, seriousness, steps) values ($1, $2, 'T', 'W', 'small', '{1}')", [test, r!.id]);
    await d.as('service_role', null, "insert into public.findings (test_id, place, title, why, seriousness, problems) select $1, 1, 'T', 'W', 'small', array_agg(id) from public.problems where test_id = $1", [test]);
    await d.as('service_role', null, "insert into public.checks (test_id, rule, help, help_url, impact, places, example) values ($1, 'a', 'b', 'c', 'minor', 1, 'd')", [test]);
    await d.db.query("insert into storage.objects values ('screenshots', $1), ('other', $1)", [`${test}/${r!.id}/step-01.png`]);
    for (const table of ['public.tests', 'public.tester_runs', 'public.steps', 'public.problems', 'public.findings', 'public.checks', 'storage.objects']) {
      expect(await d.as('authenticated', me, `select * from ${table}`), table).toHaveLength(1);
      expect(await d.as('authenticated', stranger, `select * from ${table}`), table).toHaveLength(0);
    }
    for (const table of ['tests', 'tester_runs', 'steps', 'problems', 'findings', 'checks']) await expect(d.as('anon', null, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
  });
  it('never lets the website write to a table', async () => {
    const test = await start(me);
    await expect(d.as('authenticated', me, 'delete from public.tests')).rejects.toThrow(/permission denied/);
    await expect(d.as('authenticated', me, "update public.tester_runs set status = 'finished'")).rejects.toThrow(/permission denied/);
    await expect(d.as('authenticated', me, "insert into public.tests (owner, kind, link, task) values ($1, 'site', 'x', 'abc')", [me])).rejects.toThrow(/permission denied/);
    await expect(d.as('authenticated', me, "insert into public.problems (test_id, run_id, title, why, seriousness, steps) select $1, id, 'a', 'b', 'small', '{1}' from public.tester_runs", [test])).rejects.toThrow(/permission denied/);
  });
  it('keeps the worker functions for the worker', async () => {
    for (const role of ['anon', 'authenticated'] as const) {
      await expect(d.as(role, me, 'select * from public.take_next_run()')).rejects.toThrow(/permission denied/);
      await expect(d.as(role, me, 'select * from public.take_report()')).rejects.toThrow(/permission denied/);
      await expect(d.as(role, me, 'select public.check_in(gen_random_uuid())')).rejects.toThrow(/permission denied/);
      await expect(d.as(role, me, 'select public.set_paused(gen_random_uuid(), true)')).rejects.toThrow(/permission denied/);
    }
  });
  it('lets nobody pause or stop a stranger’s test', async () => {
    const test = await start(me);
    await expect(ask(stranger, test, 'stop')).rejects.toThrow(/not_yours/);
    expect((await run()).status).toBe('waiting');
  });
});

describe('starting a test', () => {
  it('needs a visitor and their permission', async () => {
    await expect(start(null)).rejects.toThrow(/permission denied/);
    await expect(start(me, false)).rejects.toThrow(/no_permission/);
  });
  it('needs real testers, and takes them in the order you chose, each once', async () => {
    await expect(start(me, true, [])).rejects.toThrow(/no_testers/);
    await expect(start(me, true, ['lena', 'nobody'])).rejects.toThrow(/no_testers/);
    await start(me, true, ['rosa', 'omar', 'rosa']);
    const order = []; for (let i = 0; i < 3; i++) order.push((await d.as<{ tester: string }>('service_role', null, 'select * from public.take_next_run()'))[0]?.tester);
    expect(order).toEqual(['rosa', 'omar', undefined]);
  });
  it('allows one test at a time for each person', async () => {
    await start(me);
    await expect(start(me)).rejects.toThrow(/already_running/);
    await start(stranger);
  });
});

describe('the report', () => {
  const report = () => d.as<{ id: string }>('service_role', null, 'select * from public.take_report()');
  it('waits for every tester, and is handed out once', async () => {
    const test = await start(me, true, ['lena', 'omar']);
    await take(); await take(); expect(await report()).toHaveLength(0);
    await d.db.exec("update public.tester_runs set status = 'finished' where tester = 'lena'"); expect(await report()).toHaveLength(0);
    await d.db.exec("update public.tester_runs set status = 'stuck' where tester = 'omar'"); expect((await report())[0]!.id).toBe(test);
    expect(await report()).toHaveLength(0);
  });
  it('is tried again after a crash, but never more than three times', async () => {
    await start(me); await d.db.exec("update public.tester_runs set status = 'finished'");
    const later = () => d.db.exec("update public.tests set report_started_at = now() - interval '4 minutes'");
    for (let i = 0; i < 3; i++) { expect(await report()).toHaveLength(1); await later(); }
    expect(await report()).toHaveLength(0);
    expect((await d.db.query('select report from public.tests')).rows[0]).toEqual({ report: 'ready' });
  });
});

describe('the worker', () => {
  it('takes the oldest waiting run, once', async () => {
    const test = await start(me);
    expect((await take())[0]!.test_id).toBe(test);
    expect(await take()).toHaveLength(0);
  });
  it('hears pause and stop, and a stop can’t be taken back', async () => {
    const test = await start(me), id = (await take())[0]!.id;
    const heard = async () => (await d.as<{ w: string }>('service_role', null, 'select public.check_in($1) as w', [id]))[0]!.w;
    expect(await heard()).toBe('run');
    await ask(me, test, 'pause'); expect(await heard()).toBe('pause');
    await ask(me, test, 'run'); expect(await heard()).toBe('run');
    await ask(me, test, 'stop'); await ask(me, test, 'run'); expect(await heard()).toBe('stop');
  });
  it('starts nobody new while the test is paused', async () => {
    const test = await start(me, true, ['lena', 'omar']); await take();
    await ask(me, test, 'pause'); expect(await take()).toHaveLength(0);
    await ask(me, test, 'run'); expect(await take()).toHaveLength(1);
  });
  it('stops a waiting test straight away', async () => {
    await ask(me, await start(me), 'stop');
    expect(await run()).toMatchObject({ status: 'stopped', reason: 'user_stopped' });
    expect(await take()).toHaveLength(0);
  });
  it('doesn’t count paused time', async () => {
    await start(me);
    const id = (await take())[0]!.id;
    await d.as('service_role', null, 'select public.set_paused($1, true)', [id]);
    await d.db.exec("update public.tester_runs set paused_at = now() - interval '30 seconds'");
    await d.as('service_role', null, 'select public.set_paused($1, false)', [id]);
    const r = await run();
    expect(r).toMatchObject({ status: 'running', paused_at: null });
    expect(Math.round(Number(r.paused_seconds))).toBe(30);
  });
  it('ends a run when its worker has crashed', async () => {
    await start(me); await take();
    await d.db.exec("update public.tester_runs set worker_seen_at = now() - interval '2 minutes'");
    await take();
    expect(await run()).toMatchObject({ status: 'stopped', reason: 'worker_lost' });
  });
  it('refuses a problem with no proof', async () => {
    const test = await start(me), id = (await take())[0]!.id;
    await expect(d.as('service_role', null, "insert into public.problems (test_id, run_id, title, why, seriousness, steps) values ($1, $2, 'a', 'b', 'small', '{}')", [test, id])).rejects.toThrow(/check constraint/);
  });
});
