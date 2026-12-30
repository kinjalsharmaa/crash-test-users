-- Crash Test Users: the whole database.
-- Paste this once into Supabase > SQL Editor > New query, then press Run.
-- Running it twice is safe. It never deletes a test.

-- 1. Tables ------------------------------------------------------------------

create table if not exists public.tests (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('site', 'practice', 'demo')),  -- demo = a written script, not a real result
  link text not null check (char_length(link) between 1 and 2000),
  task text not null check (char_length(task) between 3 and 200),
  permission_given_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.tester_runs (
  id uuid primary key default gen_random_uuid(),
  test_id uuid not null references public.tests (id) on delete cascade,
  tester text not null,
  status text not null default 'waiting' check (status in ('waiting', 'running', 'paused', 'finished', 'stuck', 'stopped')),
  wanted text not null default 'run' check (wanted in ('run', 'pause', 'stop')),  -- what the person pressed
  reason text,
  message text,
  looking_at int not null default 0,         -- number of the newest screenshot
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ended_at timestamptz,
  paused_at timestamptz,
  paused_seconds numeric not null default 0,
  worker_seen_at timestamptz,                -- the worker says "still here" every second
  ai text,
  input_tokens int not null default 0,
  output_tokens int not null default 0,
  cost_usd numeric not null default 0,
  unique (test_id, tester)
);

create table if not exists public.steps (
  id bigint generated always as identity primary key,
  test_id uuid not null references public.tests (id) on delete cascade,
  run_id uuid not null references public.tester_runs (id) on delete cascade,
  n int not null check (n between 1 and 200),
  thought text not null,
  mood text not null check (mood in ('calm', 'unsure', 'stuck')),
  did text not null,
  x real,                                    -- where on the screen, in the page's own pixels
  y real,
  page_changed boolean not null,
  page_url text not null,
  seconds int not null,
  created_at timestamptz not null default now(),
  unique (run_id, n)
);

create table if not exists public.problems (
  id bigint generated always as identity primary key,
  test_id uuid not null references public.tests (id) on delete cascade,
  run_id uuid not null references public.tester_runs (id) on delete cascade,
  title text not null,
  why text not null,
  seriousness text not null check (seriousness in ('serious', 'medium', 'small')),
  steps int[] not null check (cardinality(steps) > 0)  -- no proof, no problem
);

create index if not exists tests_by_owner on public.tests (owner, created_at desc);
create index if not exists runs_waiting on public.tester_runs (created_at) where status = 'waiting';
create index if not exists steps_by_test on public.steps (test_id);
create index if not exists problems_by_test on public.problems (test_id);

-- 2. Privacy: you can only read your own tests -------------------------------
-- The website can read, but never write to a table directly. It has to use the
-- two functions in part 3. Only the worker, with the secret key, can write.

alter table public.tests enable row level security;
alter table public.tester_runs enable row level security;
alter table public.steps enable row level security;
alter table public.problems enable row level security;

revoke all on public.tests, public.tester_runs, public.steps, public.problems from anon, authenticated;
grant select on public.tests, public.tester_runs, public.steps, public.problems to authenticated;
grant all on public.tests, public.tester_runs, public.steps, public.problems to service_role;

drop policy if exists "read your own tests" on public.tests;
create policy "read your own tests" on public.tests for select to authenticated
  using (owner = (select auth.uid()));

drop policy if exists "read your own runs" on public.tester_runs;
create policy "read your own runs" on public.tester_runs for select to authenticated
  using (exists (select 1 from public.tests t where t.id = test_id and t.owner = (select auth.uid())));

drop policy if exists "read your own steps" on public.steps;
create policy "read your own steps" on public.steps for select to authenticated
  using (exists (select 1 from public.tests t where t.id = test_id and t.owner = (select auth.uid())));

drop policy if exists "read your own problems" on public.problems;
create policy "read your own problems" on public.problems for select to authenticated
  using (exists (select 1 from public.tests t where t.id = test_id and t.owner = (select auth.uid())));

-- 3. What the website may do -------------------------------------------------

create or replace function public.start_test(p_kind text, p_link text, p_task text, p_permission boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  new_test uuid;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_permission is not true then raise exception 'no_permission'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));  -- two quick clicks can't start two tests
  if exists (
    select 1 from public.tester_runs r join public.tests t on t.id = r.test_id
    where t.owner = me and r.status in ('waiting', 'running', 'paused')
  ) then raise exception 'already_running'; end if;
  insert into public.tests (owner, kind, link, task) values (me, p_kind, trim(p_link), trim(p_task)) returning id into new_test;
  insert into public.tester_runs (test_id, tester) values (new_test, 'lena');
  return new_test;
end $$;

create or replace function public.ask_testers(p_test uuid, p_wanted text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.tests where id = p_test and owner = auth.uid()) then raise exception 'not_yours'; end if;
  -- Nobody has started yet: stopping is instant.
  update public.tester_runs set status = 'stopped', wanted = 'stop', reason = 'user_stopped', message = 'You stopped the test.', ended_at = now()
    where test_id = p_test and status = 'waiting' and p_wanted = 'stop';
  -- A stop can't be taken back.
  update public.tester_runs set wanted = p_wanted
    where test_id = p_test and status in ('waiting', 'running', 'paused') and wanted <> 'stop';
end $$;

-- 4. What only the worker may do ---------------------------------------------

create or replace function public.take_next_run()
returns setof public.tester_runs language plpgsql security definer set search_path = '' as $$
begin
  -- A worker that has been silent for a minute has crashed, so end its runs honestly.
  update public.tester_runs set status = 'stopped', reason = 'worker_lost', message = 'The test was cut off. What was saved is still here.', ended_at = now(), paused_at = null
    where status in ('running', 'paused') and worker_seen_at < now() - interval '60 seconds';
  return query
    update public.tester_runs set status = 'running', started_at = now(), worker_seen_at = now()
    where id = (select r.id from public.tester_runs r where r.status = 'waiting' order by r.created_at limit 1 for update skip locked)
    returning *;
end $$;

-- The worker calls this every second. It gets back what the person pressed.
create or replace function public.check_in(p_run uuid)
returns text language sql security definer set search_path = '' as $$
  update public.tester_runs set worker_seen_at = now()
  where id = p_run and status in ('running', 'paused') returning wanted;
$$;

create or replace function public.set_paused(p_run uuid, p_paused boolean)
returns void language sql security definer set search_path = '' as $$
  update public.tester_runs set
    status = case when p_paused then 'paused' else 'running' end,
    paused_seconds = paused_seconds + case when not p_paused and paused_at is not null then extract(epoch from now() - paused_at) else 0 end,
    paused_at = case when p_paused then now() end
  where id = p_run and status in ('running', 'paused');
$$;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.start_test(text, text, text, boolean), public.ask_testers(uuid, text) to authenticated;
grant execute on function public.take_next_run(), public.check_in(uuid), public.set_paused(uuid, boolean) to service_role;

-- 5. Screenshots: a private folder, saved as <test>/<run>/step-01.png ---------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', false, 5242880, array['image/png'])
on conflict (id) do update set public = false;

drop policy if exists "see screenshots of your own tests" on storage.objects;
create policy "see screenshots of your own tests" on storage.objects for select to authenticated
  using (bucket_id = 'screenshots' and exists (
    select 1 from public.tests t where t.id::text = (storage.foldername(name))[1] and t.owner = (select auth.uid())
  ));

-- 6. Live updates ------------------------------------------------------------

do $$
declare name text;
begin
  foreach name in array array['tester_runs', 'steps', 'problems'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = name) then
      execute format('alter publication supabase_realtime add table public.%I', name);
    end if;
  end loop;
end $$;
