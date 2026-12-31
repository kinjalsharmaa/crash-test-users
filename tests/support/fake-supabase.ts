// A small stand-in for Supabase, so the real worker and the real website can be tested without an account.
// Behind it is a real Postgres with the real setup.sql, so the privacy rules are truly on. It has no live
// updates (Realtime): those can only be checked against a real project.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { pathToFileURL } from 'node:url';
import { startDatabase, type Role } from './database.ts';

export const testKeys = { publishable: 'sb_publishable_test', secret: 'sb_secret_test' };
const name = (s: string) => { if (!/^[a-z_]+$/.test(s)) throw new Error(`bad name ${s}`); return `"${s}"`; };

export async function startFakeSupabase(port = 0) {
  const d = await startDatabase();
  const files = new Map<string, Buffer>();
  const state = { down: false, github: true, sayNo: false, captcha: false, account: '' }; // tests can pretend the internet dropped
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const codes = new Map<string, string>(); // what "GitHub" hands back after signing in
  const session = async (id: string) => {
    const guest = (await d.db.query<{ is_anonymous: boolean }>('select is_anonymous from auth.users where id = $1', [id])).rows[0]?.is_anonymous;
    if (guest === undefined) throw new Error('User from sub claim in JWT does not exist');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated', is_anonymous: guest })}.c2ln`, refresh_token: id, token_type: 'bearer', expires_in: 3600, expires_at: exp, user: { id, aud: 'authenticated', role: 'authenticated', is_anonymous: guest, email: guest ? '' : 'sam@example.com', app_metadata: {}, user_metadata: guest ? {} : { full_name: 'Sam Reed' }, created_at: new Date().toISOString() } };
  };
  const who = (req: IncomingMessage): { role: Role; uid: string | null } => {
    if (req.headers.apikey === testKeys.secret) return { role: 'service_role', uid: null };
    const part = req.headers.authorization?.split('.')[1];
    return part ? { role: 'authenticated', uid: JSON.parse(Buffer.from(part, 'base64url').toString()).sub } : { role: 'anon', uid: null };
  };
  const filters = (q: URLSearchParams, values: unknown[]) => {
    const parts = [...q].filter(([k]) => !['select', 'order', 'limit', 'on_conflict', 'columns'].includes(k)).map(([k, v]) => {
      const [, op, value] = /^(eq|gt|in)\.(.*)$/.exec(v)!;
      if (op === 'in') { values.push(value!.replace(/^\(|\)$/g, '').split(',').map((x) => x.replaceAll('"', ''))); return `${name(k)}::text = any($${values.length}::text[])`; }
      values.push(value); return op === 'eq' ? `${name(k)}::text = $${values.length}` : `${name(k)} > $${values.length}::int`;
    });
    return parts.length ? ` where ${parts.join(' and ')}` : '';
  };

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url!, 'http://x'), path = url.pathname, q = url.searchParams;
    const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
    const raw = Buffer.concat(chunks), body = () => JSON.parse(raw.toString() || '{}');
    const send = (status: number, data?: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(data === undefined ? undefined : JSON.stringify(data)); };
    const { role, uid } = who(req);
    if (path === '/auth/v1/signup' && state.captcha && body().gotrue_meta_security?.captcha_token !== 'a-person') return send(400, { code: 400, error_code: 'captcha_failed', msg: 'captcha protection: request disallowed' });
    if (path === '/auth/v1/signup') return send(200, await session(await d.addUser()));
    if (path === '/auth/v1/token') return send(200, await session(q.get('grant_type') === 'pkce' ? codes.get(body().auth_code)! : body().refresh_token));
    if (path === '/auth/v1/user') return send(200, (await session(uid!)).user);
    const admin = /^\/auth\/v1\/admin\/users\/([\w-]+)$/.exec(path)?.[1];
    if (admin) {
      if (role !== 'service_role') return send(403, { message: 'not allowed' });
      if (!(await d.db.query('select 1 from auth.users where id = $1', [admin])).rows.length) return send(404, { code: 404, error_code: 'user_not_found', msg: 'User not found' });
      if (req.method === 'DELETE') { await d.db.query('delete from auth.users where id = $1', [admin]); return send(200, {}); }
      return send(200, (await session(admin)).user);
    }
    if (path === '/auth/v1/logout') return send(204);
    if (path === '/auth/v1/settings') return send(200, { external: { github: state.github } });
    if (path === '/auth/v1/authorize') { // pretends the person said yes (or no) on GitHub's page
      const to = new URL(q.get('redirect_to')!);
      if (state.sayNo) { to.searchParams.set('error', 'access_denied'); to.searchParams.set('error_description', 'The user said no'); }
      else { state.account ||= await d.addUser(false); const code = crypto.randomUUID(); codes.set(code, state.account); to.searchParams.set('code', code); }
      return void res.writeHead(302, { location: to.href }).end();
    }

    if (path === '/storage/v1/object/list/screenshots') { // like Supabase: only the next level, folders without an id
      const { prefix } = body() as { prefix: string }, seen = await d.as<{ name: string }>(role, uid, "select name from storage.objects where bucket_id = 'screenshots'");
      return send(200, [...new Set(seen.filter((f) => f.name.startsWith(`${prefix}/`)).map((f) => f.name.slice(prefix.length + 1).split('/')[0]!))].map((n) => ({ name: n })));
    }
    if (path === '/storage/v1/object/screenshots' && req.method === 'DELETE') {
      if (role !== 'service_role') return send(403, { message: 'not allowed' });
      for (const f of (body() as { prefixes: string[] }).prefixes) { files.delete(f); await d.as(role, uid, 'delete from storage.objects where name = $1', [f]); }
      return send(200, []);
    }
    const file = /^\/storage\/v1\/object\/(?:authenticated\/)?screenshots\/(.+)$/.exec(path)?.[1];
    if (file && req.method === 'GET') {
      const seen = await d.as(role, uid, "select 1 from storage.objects where bucket_id = 'screenshots' and name = $1", [file]);
      if (!seen.length) return send(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
      res.writeHead(200, { 'content-type': 'image/png' }); return void res.end(files.get(file));
    }
    if (file) {
      if (role !== 'service_role') return send(403, { message: 'not allowed' });
      const start = raw.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47])); // the picture, wherever it sits in the request
      files.set(file, raw.subarray(start));
      await d.as(role, uid, "insert into storage.objects select 'screenshots', $1 where not exists (select 1 from storage.objects where name = $1)", [file]);
      return send(200, { Id: file, Key: `screenshots/${file}` });
    }

    const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(path)?.[1];
    if (fn) {
      const args = Object.entries(body());
      const info = (await d.db.query<{ set: boolean; type: string }>('select proretset as set, prorettype::regtype::text as type from pg_proc where proname = $1', [fn])).rows[0]!;
      const rows = await d.as(role, uid, `select ${info.set ? '*' : 'r'} from public.${name(fn)}(${args.map(([k], i) => `${name(k)} => $${i + 1}`).join(', ')}) ${info.set ? '' : 'as r'}`, args.map(([, v]) => v));
      if (info.type === 'void') return send(204);
      return send(200, info.set ? rows : rows[0]!.r);
    }
    const table = `public.${name(/^\/rest\/v1\/(\w+)$/.exec(path)![1]!)}`, values: unknown[] = [];
    if (req.method === 'GET') {
      const columns = (q.get('select') ?? '*').split(',').map((c) => (c === '*' ? c : name(c))).join(', ');
      const [by, way] = (q.get('order') ?? '').split('.');
      const rows = await d.as(role, uid, `select ${columns} from ${table}${filters(q, values)}${by ? ` order by ${name(by)} ${way === 'desc' ? 'desc' : 'asc'}` : ''}${q.get('limit') ? ` limit ${Number(q.get('limit'))}` : ''}`, values);
      if (!req.headers.accept?.includes('object')) return send(200, rows);
      return rows.length === 1 ? send(200, rows[0]) : send(406, { code: 'PGRST116', message: 'no single row', details: `The result contains ${rows.length} rows` });
    }
    if (req.method === 'PATCH') {
      const set = Object.entries(body()).map(([k, v]) => { values.push(v); return `${name(k)} = $${values.length}`; }).join(', ');
      await d.as(role, uid, `update ${table} set ${set}${filters(q, values)}`, values);
      return send(204);
    }
    if (req.method === 'DELETE') { await d.as(role, uid, `delete from ${table}${filters(q, values)}`, values); return send(204); }
    const rows = [body()].flat() as Record<string, unknown>[];
    for (const row of rows) {
      const keys = Object.keys(row), clash = q.get('on_conflict')?.split(',').map(name).join(', ') ?? (req.headers.prefer?.includes('merge-duplicates') ? 'id' : undefined);
      await d.as(role, uid, `insert into ${table} (${keys.map(name).join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})${clash ? ` on conflict (${clash}) do update set ${keys.map((k) => `${name(k)} = excluded.${name(k)}`).join(', ')}` : ''}`, Object.values(row));
    }
    send(201);
  }
  const server = createServer((req, res) => {
    if (state.down) return void req.destroy();
    res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', '*, authorization'); res.setHeader('access-control-allow-methods', '*');
    if (req.method === 'OPTIONS') return void res.writeHead(204).end();
    handle(req, res).catch((e: Error & { code?: string }) => res.writeHead(400, { 'content-type': 'application/json' }).end(JSON.stringify({ code: e.code ?? 'P0001', message: e.message })));
  });
  await new Promise<void>((done) => server.listen(port, '127.0.0.1', done));
  return {
    ...d, files, state, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    close: async () => { server.closeAllConnections(); await new Promise((done) => server.close(done)); await d.close(); },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) console.log(`Stand-in Supabase for tests: ${(await startFakeSupabase(4200)).url}`);
