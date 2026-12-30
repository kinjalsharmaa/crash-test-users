// A real Postgres, running inside the tests, with the few Supabase parts that setup.sql needs.
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const supabaseParts = `
  create role anon; create role authenticated; create role service_role bypassrls;
  create schema auth; create schema storage;
  create table auth.users (id uuid primary key, is_anonymous boolean not null default true);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  alter table storage.objects enable row level security;
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  create publication supabase_realtime;
  grant usage on schema public, auth, storage to anon, authenticated, service_role;
  grant execute on all functions in schema auth, storage to anon, authenticated, service_role;
  grant all on storage.objects to anon, authenticated, service_role;
  -- Supabase gives new functions and tables away by default, so setup.sql has to take that back.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
`;
export type Role = 'anon' | 'authenticated' | 'service_role';

export async function startDatabase() {
  const db = new PGlite();
  await db.exec(supabaseParts);
  const setup = await readFile(new URL('../../supabase/setup.sql', import.meta.url), 'utf8');
  await db.exec(setup);
  await db.exec(setup); // running it twice must be safe
  return {
    db,
    addUser: async (guest = true) => (await db.query<{ id: string }>('insert into auth.users values (gen_random_uuid(), $1) returning id', [guest])).rows[0]!.id,
    /** Runs one query exactly as that visitor would, with every privacy rule on. */
    as: <T = Record<string, unknown>>(role: Role, uid: string | null, sql: string, values: unknown[] = []) => db.transaction(async (tx) => {
      await tx.query("select set_config('request.uid', $1, true)", [uid ?? '']);
      await tx.exec(`set local role ${role}`);
      return (await tx.query<T>(sql, values)).rows;
    }),
    close: () => db.close(),
  };
}
export type TestDatabase = Awaited<ReturnType<typeof startDatabase>>;
