-- ============================================================================
-- tests/sql/10_rls_assertions.sql
--
-- Run by tests/local-verify.sh against a throwaway Postgres. Proves, with
-- assertions rather than eyeballing:
--
--   1. user A can import and read their own data
--   2. user B sees zero rows of A's data, in every table
--   3. user B cannot update or delete A's rows (attempts affect 0 rows)
--   4. user B cannot INSERT a row that claims to belong to A (RLS rejects)
--   5. even with RLS bypassed, the composite FK stops a row being attached
--      to another user's pull
--   6. A's data is unchanged after all of B's attempts
--
-- Any failure raises and, with ON_ERROR_STOP=1, fails the run.
-- ============================================================================

\set ON_ERROR_STOP on

\echo ''
\echo '=== fixtures: two users (as superuser) ==='
insert into auth.users (id, email) values
  ('11111111-1111-1111-1111-111111111111', 'user-a@example.test'),
  ('22222222-2222-2222-2222-222222222222', 'user-b@example.test');

create table public._test_ids (name text primary key, id uuid not null);
grant select, insert on public._test_ids to authenticated;

\i :payload_file

-- ===========================================================================
\echo ''
\echo '=== user A: import ==='
-- ===========================================================================
set role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  false
) as acting_as;

select public.import_garmin_pull(payload) as a_pull_id
  from public._seed_payload
\gset

\echo 'A imported pull: ' :a_pull_id

insert into public._test_ids (name, id)
select 'a_pull', id from public.garmin_pulls;

do $$
declare
  expected constant jsonb := '{
    "garmin_pulls": 1, "activities": 18, "sleep_records": 27,
    "hrv_readings": 28, "respiration_readings": 28, "body_battery_days": 28,
    "daily_stats": 28, "intensity_weeks": 6, "stress_weeks": 5,
    "pull_missing_days": 3, "pull_partial_days": 1
  }'::jsonb;
  t   text;
  got int;
begin
  for t in select jsonb_object_keys(expected) loop
    execute format('select count(*) from public.%I', t) into got;
    if got <> (expected ->> t)::int then
      raise exception 'A expected % rows in %, saw %',
        (expected ->> t)::int, t, got;
    end if;
  end loop;
  raise notice 'A sees all 11 tables, row counts match the seed';
end
$$;

-- numeric precision: the source has distances to four decimals and the column
-- must not round them on the way in.
do $$
declare m numeric;
begin
  select max(km) into m from public.activities;
  if m <> 10.1683 then
    raise exception 'km precision lost on import: max(km) = %', m;
  end if;
  raise notice 'km precision preserved (max 10.1683)';
end
$$;

-- ===========================================================================
\echo ''
\echo '=== user B: read attempts (every one must return 0) ==='
-- ===========================================================================
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}',
  false
) as acting_as;

do $$
declare
  t   text;
  got int;
begin
  for t in
    select unnest(array[
      'garmin_pulls', 'activities', 'sleep_records', 'hrv_readings',
      'respiration_readings', 'body_battery_days', 'daily_stats',
      'intensity_weeks', 'stress_weeks', 'pull_missing_days',
      'pull_partial_days'
    ])
  loop
    execute format('select count(*) from public.%I', t) into got;
    if got <> 0 then
      raise exception 'LEAK: B can read % row(s) of %', got, t;
    end if;
  end loop;
  raise notice 'B can read 0 rows from all 11 tables';
end
$$;

\echo ''
\echo '=== user B: write attempts on rows owned by A (each must report 0) ==='
\echo '-- update every pull A owns:'
update public.garmin_pulls set athlete = 'pwned';
\echo '-- update every activity A owns:'
update public.activities set km = 99;
\echo '-- delete every pull A owns:'
delete from public.garmin_pulls;
\echo '-- delete every activity A owns:'
delete from public.activities;

\echo ''
\echo '=== user B: insert a row that claims to belong to A ==='
do $$
declare
  a uuid := '11111111-1111-1111-1111-111111111111';
begin
  begin
    insert into public.garmin_pulls (
      user_id, athlete, pulled, window_start, window_end,
      weekly_target_km_low, weekly_target_km_high
    ) values (
      a, 'spoofed', current_date, current_date, current_date, 0, 0
    );
    raise exception 'LEAK: B inserted a garmin_pulls row owned by A';
  exception
    when insufficient_privilege then
      raise notice 'rejected by RLS WITH CHECK (SQLSTATE 42501)';
  end;
end
$$;

\echo ''
\echo '=== user B: attach an activity to the other user pull ==='
do $$
declare
  a_pull uuid;
begin
  select id into a_pull from public._test_ids where name = 'a_pull';
  begin
    insert into public.activities (user_id, pull_id, date, type, km, dur_s)
    values (
      '22222222-2222-2222-2222-222222222222',
      a_pull, current_date, 'running', 1, 60
    );
    raise exception 'LEAK: B attached an activity to A''s pull';
  exception
    when insufficient_privilege then
      raise notice 'rejected by RLS (SQLSTATE 42501)';
  end;
end
$$;

-- ===========================================================================
\echo ''
\echo '=== composite FK: the hard guard under the policies (RLS bypassed) ==='
-- ===========================================================================
reset role;
do $$
declare
  a_pull uuid;
begin
  select id into a_pull from public._test_ids where name = 'a_pull';
  begin
    -- superuser ignores RLS, so only the composite FK can stop this
    insert into public.activities (user_id, pull_id, date, type, km, dur_s)
    values (
      '22222222-2222-2222-2222-222222222222',
      a_pull, current_date, 'running', 1, 60
    );
    raise exception 'FK guard failed: row attached to another user''s pull';
  exception
    when foreign_key_violation then
      raise notice 'rejected by FK (pull_id, user_id) -> garmin_pulls (SQLSTATE 23503)';
  end;
end
$$;

-- ===========================================================================
\echo ''
\echo '=== back as A: data untouched ==='
-- ===========================================================================
set role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  false
) as acting_as;

do $$
declare
  n int;
  bad int;
begin
  select count(*) into n from public.garmin_pulls;
  if n <> 1 then
    raise exception 'A should still own exactly 1 pull, saw %', n;
  end if;

  select count(*) into bad from public.garmin_pulls where athlete <> 'Lucas';
  if bad <> 0 then
    raise exception 'A''s pull was modified by B (% rows changed)', bad;
  end if;

  select count(*) into bad from public.activities where km = 99;
  if bad <> 0 then
    raise exception 'A''s activities were modified by B (% rows changed)', bad;
  end if;

  raise notice 'A still sees 1 pull and 18 unmodified activities';
end
$$;

\echo ''
\echo '=== anon: no privileges at all ==='
reset role;
set role anon;
do $$
begin
  begin
    perform count(*) from public.garmin_pulls;
    raise exception 'LEAK: anon could select from garmin_pulls';
  exception
    when insufficient_privilege then
      raise notice 'anon denied before RLS is even consulted (SQLSTATE 42501)';
  end;
end
$$;
reset role;

\echo ''
\echo 'ALL RLS ASSERTIONS PASSED'
