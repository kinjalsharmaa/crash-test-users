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

describe('sharing a report', () => {
  const share = (uid: string, test: string, on = true) => d.as<{ k: string | null }>('authenticated', uid, 'select public.share_test($1, $2) as k', [test, on]).then((r) => r[0]!.k);
  const openLink = (uid: string, key: string) => d.as<{ id: string }>('authenticated', uid, 'select public.open_shared($1) as id', [key]).then((r) => r[0]!.id);
  const ready = async () => { const test = await start(me); await d.db.exec("update public.tester_runs set status = 'finished'; update public.tests set report = 'ready'"); await d.db.query("insert into storage.objects values ('screenshots', $1)", [`${test}/run/step-01.png`]); return test; };
  const sees = async (uid: string) => { const n = []; for (const table of ['public.tests', 'public.tester_runs', 'storage.objects']) n.push((await d.as('authenticated', uid, `select * from ${table}`)).length); return n; };
  beforeEach(() => d.db.exec('delete from storage.objects'));

  it('lets someone with the link read that one test, until it is switched off', async () => {
    const test = await ready(), key = (await share(me, test))!;
    expect(key).toMatch(/^[0-9a-f]{64}$/); expect(await share(me, test)).toBe(key);
    expect(await sees(stranger)).toEqual([0, 0, 0]);
    expect(await openLink(stranger, key)).toBe(test); expect(await openLink(stranger, key)).toBe(test);
    await d.db.query("update public.tests set report = 'ready'"); const other = await start(me);
    expect(await sees(stranger)).toEqual([1, 1, 1]); expect(await d.as('authenticated', stranger, 'select id from public.tests')).not.toContainEqual({ id: other });
    await share(me, test, false);
    expect(await sees(stranger)).toEqual([0, 0, 0]);
    await expect(openLink(stranger, key)).rejects.toThrow(/no_share/);
    const next = await share(me, test); expect(next).not.toBe(key); expect(await sees(stranger)).toEqual([0, 0, 0]);
  });
  it('only lets readers read', async () => {
    const test = await ready(), key = (await share(me, test))!; await openLink(stranger, key);
    await expect(share(stranger, test)).rejects.toThrow(/not_yours/); await expect(share(stranger, test, false)).rejects.toThrow(/not_yours/);
    await expect(ask(stranger, test, 'stop')).rejects.toThrow(/not_yours/);
    expect(await d.as('authenticated', stranger, 'select * from public.shares')).toHaveLength(0);
    expect(await d.as('authenticated', stranger, 'select * from public.my_tests()')).toHaveLength(0);
    expect(await d.as('authenticated', me, 'select * from public.shares')).toHaveLength(1);
  });
  it('refuses guesses, visitors without a session, and tests that are not ready', async () => {
    await expect(share(me, await start(me))).rejects.toThrow(/not_ready/);
    for (const guess of ['', '%', 'a'.repeat(64)]) await expect(openLink(stranger, guess)).rejects.toThrow(/no_share/);
    await expect(d.as('anon', null, "select public.open_shared('x')")).rejects.toThrow(/permission denied/);
  });
});

describe('daily limits', () => {
  const done = () => d.db.exec("update public.tester_runs set status = 'finished'");
  const demo = () => d.as('authenticated', me, "select public.start_test('demo', 'practice', 'Book tickets', true, array['lena'])");
  beforeEach(() => d.db.exec('truncate public.spending'));
  it('allows three real tests in 24 hours, and says when the next one is', async () => {
    for (let i = 0; i < 3; i++) { await start(me); await done(); }
    await d.db.exec("update public.tests set created_at = now() - interval '19 hours 30 minutes'");
    await expect(start(me)).rejects.toThrow('daily_limit:3:5');
    await demo(); await done(); await start(stranger); await done(); // demos and other people are not affected
    await d.db.exec("update public.tests set created_at = now() - interval '25 hours'"); await start(me);
  });
  it('stops everyone when the day’s money is spent, even if the tests are deleted', async () => {
    await start(me); await done(); await d.db.exec('update public.tester_runs set cost_usd = 0.7'); await d.db.exec('update public.tests set report_cost_usd = 0.2');
    await start(stranger); await done(); await d.db.exec('delete from public.tests');
    expect(Number((await d.db.query<{ usd: string }>('select usd from public.spending')).rows[0]!.usd)).toBeCloseTo(0.9);
    await start(me); await done(); await d.db.exec('update public.tester_runs set cost_usd = 0.1');
    await expect(start(stranger)).rejects.toThrow(/spend_limit/); await demo();
  });
  it('counts testers who are busy at their most expensive', async () => {
    const left = async (id: string) => Number((await d.as<{ n: string }>('service_role', null, 'select public.spend_left($1, 0.5) as n', [id]))[0]!.n);
    await start(me, true, ['lena', 'omar']); const [a] = await take(); expect(await left(a!.id)).toBe(1);
    await take(); expect(await left(a!.id)).toBe(0.5);
  });
});

describe('accounts', () => {
  const pack = (uid: string) => d.as<{ k: string }>('authenticated', uid, 'select public.pack_my_tests() as k').then((r) => r[0]!.k);
  const unpack = (uid: string, key: string) => d.as<{ n: number }>('authenticated', uid, 'select public.unpack_my_tests($1) as n', [key]).then((r) => r[0]!.n);
  const users = async () => (await d.db.query<{ id: string }>('select id from auth.users')).rows.map((r) => r.id);

  it('moves a guest’s tests to their account, once', async () => {
    const account = await d.addUser(false), test = await start(me), key = await pack(me);
    await expect(unpack(stranger, key)).rejects.toThrow(/not_signed_in/); // only a real account can receive them
    expect(await unpack(account, key)).toBe(1); expect(await d.as('authenticated', account, 'select id from public.tests')).toEqual([{ id: test }]);
    expect(await users()).not.toContain(me); expect(await unpack(account, key)).toBe(0);
  });
  it('refuses old tickets, guesses and tickets from real accounts', async () => {
    const account = await d.addUser(false); await start(me); const key = await pack(me);
    expect(await unpack(account, 'guess')).toBe(0); await d.db.exec("update public.moves set created_at = now() - interval '2 hours'");
    expect(await unpack(account, key)).toBe(0); expect(await users()).toContain(me); await expect(pack(account)).rejects.toThrow(/not_a_guest/);
    const late = await pack(me); await d.db.query('update auth.users set is_anonymous = false where id = $1', [me]);
    expect(await unpack(account, late)).toBe(0); expect(await users()).toContain(me); // became an account in between: nothing is taken from it
  });
  it('deletes everything that is yours, and nothing else', async () => {
    const mine = await start(me), theirs = await start(stranger);
    await d.as('authenticated', me, "select public.set_default_testers(array['rosa', 'mei'])");
    await take(); await expect(d.as('authenticated', me, 'select public.delete_my_data()')).rejects.toThrow(/still_running/);
    await d.db.exec("update public.tester_runs set status = 'finished'"); await d.as('authenticated', me, 'select public.delete_my_data()');
    expect(await users()).not.toContain(me); expect(await users()).toContain(stranger);
    for (const table of ['tests', 'tester_runs']) expect((await d.db.query(`select * from public.${table}`)).rows, table).toHaveLength(1);
    expect((await d.db.query('select * from public.profiles')).rows).toHaveLength(0);
    expect(await d.as('service_role', null, 'select * from public.pictures_to_delete()')).toContainEqual({ test_id: mine }); expect(await d.as('authenticated', stranger, 'select id from public.tests')).toEqual([{ id: theirs }]);
  });
  it('lists only your own tests, with what changed', async () => {
    const first = await start(me); await d.db.exec("update public.tester_runs set status = 'finished'"); await start(stranger); const second = await start(me);
    await d.db.query('update public.tests set compared_with = $1 where id = $2', [first, second]);
    const mine = await d.as<Record<string, unknown>>('authenticated', me, 'select * from public.my_tests()');
    expect(mine.map((t) => [t.id, t.first_time, t.compared_with])).toEqual([[second, false, first], [first, true, null]]);
    expect(mine[1]!.runs).toMatchObject([{ tester: 'lena', status: 'finished' }]);
  });
});

describe('screenshots', () => {
  const old = () => d.as<{ test_id: string }>('service_role', null, 'select * from public.pictures_to_delete()');
  beforeEach(() => d.db.exec('truncate public.leftover_pictures'));
  it('go after 30 days, and only then', async () => {
    const test = await start(me); await d.db.exec("update public.tester_runs set status = 'finished'"); await d.db.exec("update public.tests set created_at = now() - interval '29 days'"); expect(await old()).toEqual([]);
    await d.db.exec("update public.tests set created_at = now() - interval '31 days'"); expect(await old()).toEqual([{ test_id: test }]);
    await d.as('service_role', null, 'select public.pictures_are_deleted($1)', [test]); expect(await old()).toEqual([]);
  });
});

describe('the new tables', () => {
  it('are closed to the website, except your own link and settings', async () => {
    for (const table of ['share_readers', 'moves', 'app_limits', 'spending', 'leftover_pictures']) for (const role of ['anon', 'authenticated'] as const) await expect(d.as(role, me, `select * from public.${table}`), table).rejects.toThrow(/permission denied/);
    for (const table of ['shares', 'profiles']) { await expect(d.as('authenticated', me, `delete from public.${table}`), table).rejects.toThrow(/permission denied/); await expect(d.as('anon', null, `select * from public.${table}`), table).rejects.toThrow(/permission denied/); }
    for (const call of ['spent_today()', 'spend_left(null, 1)', 'pictures_to_delete()', 'pictures_are_deleted(gen_random_uuid())']) await expect(d.as('authenticated', me, `select public.${call}`), call).rejects.toThrow(/permission denied/);
    await d.as('authenticated', me, "select public.set_default_testers(array['mei'])");
    expect(await d.as('authenticated', me, 'select default_testers from public.profiles')).toHaveLength(1); expect(await d.as('authenticated', stranger, 'select * from public.profiles')).toHaveLength(0);
  });
});
