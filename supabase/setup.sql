-- Crash Test Users: the whole database.
-- Paste this once into Supabase > SQL Editor > New query, then press Run.
-- Running it again is safe, and needed after an update. It never deletes a test.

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

-- Stage 3: the report. It is written once, when every tester has ended.
alter table public.tests add column if not exists report text not null default 'waiting' check (report in ('waiting', 'writing', 'ready'));
alter table public.tests add column if not exists report_note text;            -- in plain words, when a part is missing
alter table public.tests add column if not exists report_started_at timestamptz;
alter table public.tests add column if not exists report_tries int not null default 0;
alter table public.tests add column if not exists report_cost_usd numeric not null default 0;
alter table public.steps add column if not exists view int not null default 1;  -- goes up when the tester sees a new screen

-- One problem in the report. It can join what several testers said.
create table if not exists public.findings (
  id bigint generated always as identity primary key,
  test_id uuid not null references public.tests (id) on delete cascade,
  place int not null,                        -- 1 = worst
  title text not null,
  why text not null,
  seriousness text not null check (seriousness in ('serious', 'medium', 'small')),
  fix text,                                  -- a suggestion, or empty if there is none
  before text,
  after text,
  guidelines text[] not null default '{}',
  problems bigint[] not null check (cardinality(problems) > 0),  -- the proof: what testers said, with their steps
  unique (test_id, place)
);

-- What axe-core, an automatic accessibility checker, found. Kept apart from the testers.
create table if not exists public.checks (
  id bigint generated always as identity primary key,
  test_id uuid not null references public.tests (id) on delete cascade,
  rule text not null,
  help text not null,
  help_url text not null,
  impact text not null,
  places int not null,
  example text not null,
  unique (test_id, rule)
);

-- Stage 4: accounts, share links, comparing, deleting and daily limits.
alter table public.tests add column if not exists compared_with uuid references public.tests (id) on delete set null;  -- the earlier test of the same thing
alter table public.tests add column if not exists pictures_deleted_at timestamptz;
alter table public.findings add column if not exists same_as bigint references public.findings (id) on delete set null; -- the same problem in that earlier test

-- A share link. Switching it off deletes the row, and everyone who opened it loses access with it.
create table if not exists public.shares (
  test_id uuid primary key references public.tests (id) on delete cascade,
  key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),  -- 64 random letters and numbers
  created_at timestamptz not null default now()
);
create table if not exists public.share_readers (
  test_id uuid not null references public.shares (test_id) on delete cascade,
  reader uuid not null references auth.users (id) on delete cascade,
  primary key (test_id, reader)
);
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  default_testers text[] not null default array['lena']
);
-- A one-time ticket, so a guest's tests can move to the account they already have.
create table if not exists public.moves (
  from_user uuid primary key references auth.users (id) on delete cascade,
  key text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
-- The limits. The numbers live in src/config/limits.ts: the worker copies them here when it starts.
create table if not exists public.app_limits (
  id int primary key default 1 check (id = 1),
  tests_a_day int not null default 3,
  spend_a_day_usd numeric not null default 1,
  keep_pictures_days int not null default 30
);
insert into public.app_limits (id) values (1) on conflict do nothing;
-- What the AI cost each day. It holds no names, and deleting a test doesn't give money back.
create table if not exists public.spending (day date primary key, usd numeric not null default 0);
-- Tests that are gone, whose screenshots the worker still has to delete.
create table if not exists public.leftover_pictures (test_id uuid primary key, created_at timestamptz not null default now());

create index if not exists findings_by_test on public.findings (test_id);
create index if not exists checks_by_test on public.checks (test_id);

create index if not exists tests_by_owner on public.tests (owner, created_at desc);
create index if not exists runs_waiting on public.tester_runs (created_at) where status = 'waiting';
create index if not exists steps_by_test on public.steps (test_id);
create index if not exists problems_by_test on public.problems (test_id);

-- 2. Privacy: you can only read your own tests -------------------------------
-- The website can read, but never write to a table directly. It has to use the
-- functions in part 3. Only the worker, with the secret key, can write.

alter table public.tests enable row level security;
alter table public.tester_runs enable row level security;
alter table public.steps enable row level security;
alter table public.problems enable row level security;
alter table public.findings enable row level security;
alter table public.checks enable row level security;
alter table public.shares enable row level security;
alter table public.share_readers enable row level security;
alter table public.profiles enable row level security;
alter table public.moves enable row level security;
alter table public.app_limits enable row level security;
alter table public.spending enable row level security;
alter table public.leftover_pictures enable row level security;

revoke all on public.tests, public.tester_runs, public.steps, public.problems, public.findings, public.checks,
  public.shares, public.share_readers, public.profiles, public.moves, public.app_limits, public.spending, public.leftover_pictures from anon, authenticated;
grant select on public.tests, public.tester_runs, public.steps, public.problems, public.findings, public.checks, public.shares, public.profiles to authenticated;
grant all on public.tests, public.tester_runs, public.steps, public.problems, public.findings, public.checks,
  public.shares, public.share_readers, public.profiles, public.moves, public.app_limits, public.spending, public.leftover_pictures to service_role;

-- The one privacy rule: you started the test, or you opened its share link and the link is still on.
create or replace function public.can_read(p_test uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.tests t where t.id = p_test and t.owner = auth.uid())
      or exists (select 1 from public.share_readers r where r.test_id = p_test and r.reader = auth.uid());
$$;

drop policy if exists "read your own tests" on public.tests;
create policy "read your own tests" on public.tests for select to authenticated using (public.can_read(id));
drop policy if exists "read your own runs" on public.tester_runs;
create policy "read your own runs" on public.tester_runs for select to authenticated using (public.can_read(test_id));
drop policy if exists "read your own steps" on public.steps;
create policy "read your own steps" on public.steps for select to authenticated using (public.can_read(test_id));
drop policy if exists "read your own problems" on public.problems;
create policy "read your own problems" on public.problems for select to authenticated using (public.can_read(test_id));
drop policy if exists "read your own findings" on public.findings;
create policy "read your own findings" on public.findings for select to authenticated using (public.can_read(test_id));
drop policy if exists "read your own checks" on public.checks;
create policy "read your own checks" on public.checks for select to authenticated using (public.can_read(test_id));

drop policy if exists "see your own share links" on public.shares;
create policy "see your own share links" on public.shares for select to authenticated
  using (exists (select 1 from public.tests t where t.id = test_id and t.owner = (select auth.uid())));
drop policy if exists "see your own profile" on public.profiles;
create policy "see your own profile" on public.profiles for select to authenticated using (id = (select auth.uid()));

-- 3. What the website may do -------------------------------------------------

drop function if exists public.start_test(text, text, text, boolean);  -- the Stage 2 version, with one tester
create or replace function public.start_test(p_kind text, p_link text, p_task text, p_permission boolean, p_testers text[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  new_test uuid;
  most public.app_limits;
  today int;
  hours int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if p_permission is not true then raise exception 'no_permission'; end if;
  if coalesce(cardinality(p_testers), 0) = 0 or not p_testers <@ array['lena', 'omar', 'mei', 'aarav', 'rosa'] then raise exception 'no_testers'; end if;
  perform pg_advisory_xact_lock(hashtextextended(me::text, 0));  -- two quick clicks can't start two tests
  if exists (
    select 1 from public.tester_runs r join public.tests t on t.id = r.test_id
    where t.owner = me and r.status in ('waiting', 'running', 'paused')
  ) then raise exception 'already_running'; end if;
  if p_kind <> 'demo' then  -- the demo uses no AI, so it is always free
    select * into most from public.app_limits;
    select count(*), ceil(extract(epoch from min(created_at) + interval '24 hours' - now()) / 3600) into today, hours
      from public.tests where owner = me and kind <> 'demo' and created_at > now() - interval '24 hours';
    if today >= most.tests_a_day then raise exception 'daily_limit:%:%', most.tests_a_day, hours; end if;
    if public.spent_today() >= most.spend_a_day_usd then raise exception 'spend_limit'; end if;
  end if;
  insert into public.tests (owner, kind, link, task) values (me, p_kind, trim(p_link), trim(p_task)) returning id into new_test;
  -- A tiny gap between them keeps their order in the queue.
  insert into public.tester_runs (test_id, tester, created_at)
    select new_test, who, now() + min(place) * interval '1 millisecond' from unnest(p_testers) with ordinality as t (who, place) group by who;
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

-- Everything "My tests" needs, in one go. It runs as you, so the privacy rules above still apply.
create or replace function public.my_tests()
returns table (id uuid, kind text, link text, task text, created_at timestamptz, report text, pictures_deleted_at timestamptz,
  problems int, compared_with uuid, earlier_problems int, first_time boolean, runs jsonb)
language sql stable set search_path = '' as $$
  select t.id, t.kind, t.link, t.task, t.created_at, t.report, t.pictures_deleted_at,
    (select count(*)::int from public.findings f where f.test_id = t.id),
    t.compared_with,
    (select count(*)::int from public.findings f where f.test_id = t.compared_with),
    not exists (select 1 from public.tests e where e.owner = t.owner and e.kind = t.kind and e.link = t.link and e.created_at < t.created_at),
    (select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'tester', r.tester, 'status', r.status, 'reason', r.reason, 'looking_at', r.looking_at) order by r.created_at), '[]') from public.tester_runs r where r.test_id = t.id)
  from public.tests t where t.owner = auth.uid() order by t.created_at desc limit 100;
$$;

-- Switches a share link on or off. On again means a new link: the old one never comes back.
create or replace function public.share_test(p_test uuid, p_on boolean)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.tests where id = p_test and owner = auth.uid()) then raise exception 'not_yours'; end if;
  if p_on is not true then delete from public.shares where test_id = p_test; return null; end if;
  if not exists (select 1 from public.tests where id = p_test and report = 'ready') then raise exception 'not_ready'; end if;
  insert into public.shares (test_id) values (p_test) on conflict do nothing;
  return (select key from public.shares where test_id = p_test);
end $$;

-- Opening a share link puts you on the list of people who can read that one test.
create or replace function public.open_shared(p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare found_test uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  select test_id into found_test from public.shares where key = p_key;
  if found_test is null then raise exception 'no_share'; end if;
  insert into public.share_readers (test_id, reader)
    select found_test, auth.uid() where not exists (select 1 from public.tests where id = found_test and owner = auth.uid())
    on conflict do nothing;
  return found_test;
end $$;

create or replace function public.set_default_testers(p_testers text[])
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if coalesce(cardinality(p_testers), 0) = 0 or not p_testers <@ array['lena', 'omar', 'mei', 'aarav', 'rosa'] then raise exception 'no_testers'; end if;
  insert into public.profiles (id, default_testers) values (auth.uid(), p_testers) on conflict (id) do update set default_testers = excluded.default_testers;
end $$;

-- A guest who already has an account: pack the tests before signing in, unpack them after.
create or replace function public.pack_my_tests()
returns text language plpgsql security definer set search_path = '' as $$
declare ticket text;
begin
  if not exists (select 1 from auth.users where id = auth.uid() and is_anonymous) then raise exception 'not_a_guest'; end if;
  delete from public.moves where from_user = auth.uid();
  insert into public.moves (from_user) values (auth.uid()) returning key into ticket;
  return ticket;
end $$;

create or replace function public.unpack_my_tests(p_key text)
returns int language plpgsql security definer set search_path = '' as $$
declare guest uuid; moved int;
begin
  if not exists (select 1 from auth.users where id = auth.uid() and not is_anonymous) then raise exception 'not_signed_in'; end if;
  delete from public.moves where key = p_key and created_at > now() - interval '1 hour' returning from_user into guest;  -- a ticket works once
  if guest is null or not exists (select 1 from auth.users where id = guest and is_anonymous) then return 0; end if;
  update public.tests set owner = auth.uid() where owner = guest;
  get diagnostics moved = row_count;
  insert into public.profiles select auth.uid(), default_testers from public.profiles where id = guest on conflict do nothing;
  delete from auth.users where id = guest;  -- the empty guest isn't needed any more
  return moved;
end $$;

-- Deletes the account and, with it, every test, report, link and setting. The worker then deletes the pictures.
create or replace function public.delete_my_data()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if exists (
    select 1 from public.tester_runs r join public.tests t on t.id = r.test_id
    where t.owner = auth.uid() and r.status in ('running', 'paused') and r.worker_seen_at > now() - interval '60 seconds'
  ) then raise exception 'still_running'; end if;
  delete from auth.users where id = auth.uid();
end $$;

-- 4. What only the worker may do ---------------------------------------------

create or replace function public.spent_today()
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce((select usd from public.spending where day = (now() at time zone 'utc')::date), 0);
$$;

-- What one more tester may spend today. Testers who are busy now are counted at their most expensive,
-- so running two at once can't go over the limit.
create or replace function public.spend_left(p_run uuid, p_most_each numeric)
returns numeric language sql stable security definer set search_path = '' as $$
  select l.spend_a_day_usd - public.spent_today() - p_most_each * (
    select count(*) from public.tester_runs r join public.tests t on t.id = r.test_id
    where r.id is distinct from p_run and r.status in ('running', 'paused') and t.kind <> 'demo')
  from public.app_limits l;
$$;

-- Screenshots to delete: from deleted tests, and from tests that are too old.
create or replace function public.pictures_to_delete()
returns table (test_id uuid) language sql stable security definer set search_path = '' as $$
  select l.test_id from public.leftover_pictures l
  union all
  select t.id from public.tests t, public.app_limits l
  where t.pictures_deleted_at is null and t.created_at < now() - make_interval(days => l.keep_pictures_days)
    and not exists (select 1 from public.tester_runs r where r.test_id = t.id and r.status in ('waiting', 'running', 'paused'))
  limit 20;
$$;
create or replace function public.pictures_are_deleted(p_test uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.leftover_pictures where test_id = p_test;
  update public.tests set pictures_deleted_at = now() where id = p_test;
$$;

-- Two small helpers that run by themselves: one adds up the cost, one remembers pictures to delete.
create or replace function public.add_spending()
returns trigger language plpgsql security definer set search_path = '' as $$
declare more numeric;
begin
  if tg_table_name = 'tests' then more := new.report_cost_usd - old.report_cost_usd; else more := new.cost_usd - old.cost_usd; end if;
  if more > 0 then
    insert into public.spending (day, usd) values ((now() at time zone 'utc')::date, more)
      on conflict (day) do update set usd = public.spending.usd + excluded.usd;
  end if;
  return null;
end $$;
drop trigger if exists add_run_cost on public.tester_runs;
create trigger add_run_cost after update of cost_usd on public.tester_runs for each row execute function public.add_spending();
drop trigger if exists add_report_cost on public.tests;
create trigger add_report_cost after update of report_cost_usd on public.tests for each row execute function public.add_spending();

create or replace function public.remember_pictures()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.pictures_deleted_at is null then insert into public.leftover_pictures (test_id) values (old.id) on conflict do nothing; end if;
  return null;
end $$;
drop trigger if exists remember_pictures on public.tests;
create trigger remember_pictures after delete on public.tests for each row execute function public.remember_pictures();

create or replace function public.take_next_run()
returns setof public.tester_runs language plpgsql security definer set search_path = '' as $$
begin
  -- A worker that has been silent for a minute has crashed, so end its runs honestly.
  update public.tester_runs set status = 'stopped', reason = 'worker_lost', message = 'The test was cut off. What was saved is still here.', ended_at = now(), paused_at = null
    where status in ('running', 'paused') and worker_seen_at < now() - interval '60 seconds';
  return query
    update public.tester_runs set status = 'running', started_at = now(), worker_seen_at = now()
    where id = (select r.id from public.tester_runs r where r.status = 'waiting' and r.wanted = 'run' order by r.created_at limit 1 for update skip locked)
    returning *;
end $$;

-- Hands out a test whose testers have all ended, so its report can be written. Each test only once,
-- unless the worker crashed while writing it. After three tries it gives up, so it can never cost money forever.
create or replace function public.take_report()
returns setof public.tests language sql security definer set search_path = '' as $$
  update public.tests set report = 'ready', report_note = 'The report couldn’t be finished. What the testers saved is still here.'
    where report = 'writing' and report_tries >= 3 and report_started_at < now() - interval '3 minutes';
  update public.tests set report = 'writing', report_started_at = now(), report_tries = report_tries + 1
  where id = (
    select t.id from public.tests t
    where (t.report = 'waiting' or (t.report = 'writing' and t.report_started_at < now() - interval '3 minutes'))
      and not exists (select 1 from public.tester_runs r where r.test_id = t.id and r.status in ('waiting', 'running', 'paused'))
    order by t.created_at limit 1 for update skip locked)
  returning *;
$$;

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
grant execute on function public.start_test(text, text, text, boolean, text[]), public.ask_testers(uuid, text), public.can_read(uuid), public.my_tests(), public.share_test(uuid, boolean),
  public.open_shared(text), public.set_default_testers(text[]), public.pack_my_tests(), public.unpack_my_tests(text), public.delete_my_data() to authenticated;
grant execute on function public.take_next_run(), public.take_report(), public.check_in(uuid), public.set_paused(uuid, boolean),
  public.spent_today(), public.spend_left(uuid, numeric), public.pictures_to_delete(), public.pictures_are_deleted(uuid) to service_role;

-- 5. Screenshots: a private folder, saved as <test>/<run>/step-01.png ---------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('screenshots', 'screenshots', false, 5242880, array['image/png'])
on conflict (id) do update set public = false;

drop policy if exists "see screenshots of your own tests" on storage.objects;
create policy "see screenshots of your own tests" on storage.objects for select to authenticated
  using (bucket_id = 'screenshots' and exists (
    select 1 from public.tests t where t.id::text = (storage.foldername(name))[1] and public.can_read(t.id)
  ));

-- 6. Live updates ------------------------------------------------------------

do $$
declare name text;
begin
  foreach name in array array['tests', 'tester_runs', 'steps', 'problems'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = name) then
      execute format('alter publication supabase_realtime add table public.%I', name);
    end if;
  end loop;
end $$;
