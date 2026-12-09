-- ============================================================================
-- 0003_functions.sql
--
-- The only server-side code the app needs. There is no application server:
-- Supabase's PostgREST endpoint is the API, and RLS is what protects it.
--
-- import_garmin_pull(payload jsonb)
--   Takes the exact GARMIN_DATA object the page already accepts in its paste
--   box and writes it as one atomic import: one garmin_pulls row plus all of
--   its child rows, with every existing pull for that user deactivated.
--
--   Deliberately SECURITY INVOKER. The caller's own JWT is what runs every
--   statement, so RLS applies to each insert and there is no privileged path
--   that could write a row for somebody else. A SECURITY DEFINER version
--   would need hand-rolled ownership checks; this needs none.
--
--   Atomic because a function body is a single transaction: a failure part-way
--   through leaves no half-imported pull behind.
-- ============================================================================

create or replace function public.import_garmin_pull(payload jsonb)
returns uuid
language plpgsql
security invoker                          -- explicit, and the default
set search_path = public, pg_temp
as $$
declare
  v_user  uuid := auth.uid();
  v_meta  jsonb;
  v_pull  uuid;
  v_start date;
  v_end   date;
begin
  if v_user is null then
    raise exception 'import_garmin_pull: caller is not authenticated'
      using errcode = '28000';
  end if;

  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception 'import_garmin_pull: payload must be a JSON object'
      using errcode = '22023';
  end if;

  v_meta := payload -> 'meta';

  -- Same structural checks the page performs client-side before it renders
  -- anything, so a payload the page would reject is never stored either.
  if v_meta is null then
    raise exception 'import_garmin_pull: payload.meta is required'
      using errcode = '22023';
  end if;

  if payload -> 'activities' is null
     or payload -> 'sleep' is null
     or payload -> 'hrv' is null then
    raise exception 'import_garmin_pull: payload needs activities, sleep and hrv arrays'
      using errcode = '22023';
  end if;

  if v_meta ->> 'window_start' is null
     or v_meta ->> 'window_end' is null
     or v_meta ->> 'pulled' is null
     or v_meta -> 'weekly_target_km' is null then
    raise exception 'import_garmin_pull: meta.window_start, window_end, pulled and weekly_target_km are required'
      using errcode = '22023';
  end if;

  if (v_meta ->> 'window_start') !~ '^\d{4}-\d{2}-\d{2}$'
     or (v_meta ->> 'window_end') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'import_garmin_pull: window_start and window_end must look like 2026-12-09'
      using errcode = '22023';
  end if;

  v_start := (v_meta ->> 'window_start')::date;
  v_end   := (v_meta ->> 'window_end')::date;

  -- Deactivate first: the partial unique index allows at most one active pull
  -- per user, so the new row must be the only active one when it lands.
  update public.garmin_pulls
     set is_active = false
   where user_id = v_user
     and is_active;

  insert into public.garmin_pulls (
    user_id, athlete, device, pulled, window_start, window_end,
    weekly_target_km_low, weekly_target_km_high,
    race_date, injuries,
    vo2max_latest, vo2max_first, vo2max_first_date, vo2max_last_change_date,
    vo2max_profile,
    race_prediction_5k, race_prediction_10k,
    race_prediction_half_marathon, race_prediction_marathon,
    hrv_status_latest, first_activity_on_record,
    unavailable, is_active
  )
  values (
    v_user,
    coalesce(v_meta ->> 'athlete', 'unknown'),
    v_meta ->> 'device',
    (v_meta ->> 'pulled')::date,
    v_start,
    v_end,
    coalesce((v_meta -> 'weekly_target_km' ->> 0)::numeric, 0),
    coalesce((v_meta -> 'weekly_target_km' ->> 1)::numeric, 0),
    nullif(v_meta ->> 'race_date', '')::date,
    v_meta ->> 'injuries',
    (v_meta -> 'vo2max' ->> 'latest')::numeric,
    (v_meta -> 'vo2max' ->> 'first')::numeric,
    nullif(v_meta -> 'vo2max' ->> 'first_date', '')::date,
    nullif(v_meta -> 'vo2max' ->> 'last_change_date', '')::date,
    (v_meta -> 'vo2max' ->> 'profile')::numeric,
    v_meta -> 'race_predictions' ->> '5K',
    v_meta -> 'race_predictions' ->> '10K',
    v_meta -> 'race_predictions' ->> 'half_marathon',
    v_meta -> 'race_predictions' ->> 'marathon',
    v_meta ->> 'hrv_status_latest',
    nullif(v_meta ->> 'first_activity_on_record', '')::date,
    coalesce(
      (select array_agg(x)
         from jsonb_array_elements_text(
                coalesce(v_meta -> 'unavailable', '[]'::jsonb)
              ) as x),
      '{}'::text[]
    ),
    true
  )
  returning id into v_pull;

  -- ---- children -----------------------------------------------------------
  -- jsonb_to_recordset matches column names against JSON keys, so each
  -- recordset uses the payload's own short keys (h, dur_s, r.d = drained...)
  -- and the mapping to real column names happens in the SELECT list.
  -- Anything not listed is simply ignored, which is why fewer keys than the
  -- payload has is safe.

  insert into public.activities (user_id, pull_id, date, type, km, dur_s, hr, cal)
  select v_user, v_pull, r.date, r.type, coalesce(r.km, 0), coalesce(r.dur_s, 0),
         r.hr, r.cal
    from jsonb_to_recordset(coalesce(payload -> 'activities', '[]'::jsonb))
         as r(date date, type text, km numeric, dur_s numeric,
              hr integer, cal integer)
   where r.date is not null;

  insert into public.sleep_records (
    user_id, pull_id, date, hours, score, deep_pct, rem_pct,
    awake_s, resting_hr, hrv_ms, stress
  )
  select v_user, v_pull, r.date, r.h, r.score, r.deep, r.rem,
         r.awake_s, r.rhr, r.hrv, r.stress
    from jsonb_to_recordset(coalesce(payload -> 'sleep', '[]'::jsonb))
         as r(date date, h numeric, score integer, deep numeric, rem numeric,
              awake_s integer, rhr integer, hrv integer, stress integer)
   where r.date is not null;

  insert into public.hrv_readings (user_id, pull_id, date, nightly_ms, weekly_avg_ms)
  select v_user, v_pull, r.date, r.n, r.w
    from jsonb_to_recordset(coalesce(payload -> 'hrv', '[]'::jsonb))
         as r(date date, n integer, w integer)
   where r.date is not null;

  insert into public.respiration_readings (user_id, pull_id, date, breaths_per_min)
  select v_user, v_pull, r.date, r.s
    from jsonb_to_recordset(coalesce(payload -> 'resp', '[]'::jsonb))
         as r(date date, s numeric)
   where r.date is not null;

  -- "d" in the source is drained, not a date: this is why the alias matters.
  insert into public.body_battery_days (user_id, pull_id, date, charged, drained)
  select v_user, v_pull, r.date, r.c, r.d
    from jsonb_to_recordset(coalesce(payload -> 'bb', '[]'::jsonb))
         as r(date date, c integer, d integer)
   where r.date is not null;

  insert into public.daily_stats (
    user_id, pull_id, date, total_kcal, active_kcal, steps, is_partial
  )
  select v_user, v_pull, r.date, r.tot, r.act, r.steps, coalesce(r.p, false)
    from jsonb_to_recordset(coalesce(payload -> 'stats', '[]'::jsonb))
         as r(date date, tot integer, act integer, steps integer, p boolean)
   where r.date is not null;

  insert into public.intensity_weeks (
    user_id, pull_id, week_start, moderate_min, vigorous_min, total
  )
  select v_user, v_pull, r.week_start, r.mod, r.vig, r.total
    from jsonb_to_recordset(coalesce(payload -> 'intensity_weeks', '[]'::jsonb))
         as r(week_start date, mod integer, vig integer, total integer)
   where r.week_start is not null;

  insert into public.stress_weeks (user_id, pull_id, week_start, value)
  select v_user, v_pull, r.week_start, r.v
    from jsonb_to_recordset(coalesce(payload -> 'stress_weeks', '[]'::jsonb))
         as r(week_start date, v integer)
   where r.week_start is not null;

  insert into public.pull_missing_days (user_id, pull_id, metric, date)
  select v_user, v_pull, e.key, d.val::date
    from jsonb_each(coalesce(v_meta -> 'missing_days', '{}'::jsonb)) as e(key, val)
    cross join lateral jsonb_array_elements_text(e.val) as d(val)
   where e.key in ('sleep', 'hrv_nightly', 'respiration');

  insert into public.pull_partial_days (user_id, pull_id, date)
  select v_user, v_pull, d.val::date
    from jsonb_array_elements_text(
           coalesce(v_meta -> 'partial_days', '[]'::jsonb)
         ) as d(val);

  return v_pull;
end;
$$;

comment on function public.import_garmin_pull(jsonb) is
  'Atomically imports one GARMIN_DATA payload for the calling user. SECURITY '
  'INVOKER, so every insert is filtered by RLS.';

-- Supabase grants EXECUTE to PUBLIC on new functions in public by default.
-- Close that off and hand it only to signed-in users.
revoke all on function public.import_garmin_pull(jsonb) from public;
revoke all on function public.import_garmin_pull(jsonb) from anon;
grant execute on function public.import_garmin_pull(jsonb) to authenticated;
