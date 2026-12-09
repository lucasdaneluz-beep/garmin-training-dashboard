-- ============================================================================
-- 0001_schema.sql
--
-- Tables derived ONLY from the GARMIN_DATA object embedded in the original
-- single-file page ("Garmin training.html"). Every column below maps to a key
-- that exists in that object. Where a column exists in the source data but the
-- rendering code never reads it, the column comment says so.
--
-- Source shape (unchanged by this migration):
--   meta              -> public.garmin_pulls (+ pull_missing_days, pull_partial_days)
--   activities[]      -> public.activities
--   sleep[]           -> public.sleep_records
--   hrv[]             -> public.hrv_readings
--   resp[]            -> public.respiration_readings
--   bb[]              -> public.body_battery_days
--   stats[]           -> public.daily_stats
--   intensity_weeks[] -> public.intensity_weeks
--   stress_weeks[]    -> public.stress_weeks
--
-- No table in this file is invented: each one is a top-level key of GARMIN_DATA
-- (or a nested list inside meta). Column names are my choice, mapped 1:1 in
-- js/data-shape.js. Nothing is normalised beyond that mapping.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- garmin_pulls: one row per imported GARMIN_DATA block. This is the "meta"
-- object. The dashboard reads the single row where is_active = true.
-- ----------------------------------------------------------------------------
create table public.garmin_pulls (
  id                             uuid primary key default gen_random_uuid(),
  user_id                        uuid not null default auth.uid()
                                   references auth.users (id) on delete cascade,

  -- meta.athlete, meta.device
  athlete                        text not null,
  device                         text,

  -- meta.pulled, meta.window_start, meta.window_end
  pulled                         date not null,
  window_start                   date not null,
  window_end                     date not null,

  -- meta.weekly_target_km: [low, high] -> two columns
  weekly_target_km_low           numeric(5,2) not null,
  weekly_target_km_high          numeric(5,2) not null,

  -- meta.race_date. Present in the source, always null in this data, and the
  -- UI hardcodes the words "no race booked yet" instead of reading it.
  race_date                      date,

  -- meta.injuries
  injuries                       text,

  -- meta.vo2max.{latest,first,first_date,last_change_date,profile}
  -- vo2max_profile is in the source but never rendered.
  vo2max_latest                  numeric(4,1),
  vo2max_first                   numeric(4,1),
  vo2max_first_date              date,
  vo2max_last_change_date        date,
  vo2max_profile                 numeric(4,1),

  -- meta.race_predictions.*  Stored as text exactly as the source has them
  -- ("21:03"), because the page prints them verbatim. Change to `interval`
  -- only if you want to compute with them.
  race_prediction_5k             text,
  race_prediction_10k            text,
  race_prediction_half_marathon  text,
  race_prediction_marathon       text,

  -- meta.hrv_status_latest
  hrv_status_latest              text,

  -- meta.first_activity_on_record. In the source but never rendered: the page
  -- recomputes its own first date from the arrays.
  first_activity_on_record       date,

  -- meta.unavailable: array of metric names the device does not report. In the
  -- source but never rendered.
  unavailable                    text[] not null default '{}',

  -- Which import the dashboard shows. Enforced to be at most one per user.
  is_active                      boolean not null default false,
  created_at                     timestamptz not null default now(),

  constraint garmin_pulls_window_order
    check (window_end >= window_start),
  constraint garmin_pulls_target_order
    check (weekly_target_km_low <= weekly_target_km_high),
  constraint garmin_pulls_target_non_negative
    check (weekly_target_km_low >= 0),

  -- Composite key so child tables can point at (id, user_id). This is the
  -- structural guard that stops a row being attached to another user's pull:
  -- a foreign key cannot point at a pull whose user_id is someone else's.
  constraint garmin_pulls_id_user_key unique (id, user_id)
);

create unique index garmin_pulls_one_active_per_user
  on public.garmin_pulls (user_id)
  where is_active;

create index garmin_pulls_user_id_idx on public.garmin_pulls (user_id);

comment on table public.garmin_pulls is
  'One row per imported GARMIN_DATA payload; holds the payload''s meta object.';

-- ----------------------------------------------------------------------------
-- Child tables. Every one carries user_id as well as pull_id, and every one
-- points at garmin_pulls (id, user_id) so the pair can never be mixed.
-- ----------------------------------------------------------------------------

-- GARMIN_DATA.activities[] -> {date, type, km, dur_s, hr, cal}
-- Two rows can share a date and a type (two runs on 2026-11-23), so there is
-- no natural unique key here; identity comes from the pull it belongs to.
-- `hr` and `cal` are stored but not currently rendered.
create table public.activities (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid(),
  pull_id  uuid not null,
  date     date not null,
  type     text not null,
  -- 4 decimal places: the source carries distances like 8.4289 km, and
  -- numeric(6,3) would silently round them to 8.429 on import.
  km       numeric(8,4) not null default 0,
  dur_s    numeric(8,2) not null,
  hr       integer,
  cal      integer,

  constraint activities_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint activities_km_non_negative  check (km >= 0),
  constraint activities_dur_non_negative check (dur_s >= 0)
);

create index activities_user_pull_idx on public.activities (user_id, pull_id);
create index activities_pull_date_idx on public.activities (pull_id, date);

-- GARMIN_DATA.sleep[] -> {date, h, score, deep, rem, awake_s, rhr, hrv, stress}
-- The sleep-level `hrv` is stored but unused: overnight HRV on the page comes
-- from GARMIN_DATA.hrv[] instead.
create table public.sleep_records (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid(),
  pull_id      uuid not null,
  date         date not null,
  hours        numeric(4,2),
  score        integer,
  deep_pct     numeric(4,1),
  rem_pct      numeric(4,1),
  awake_s      integer,
  resting_hr   integer,
  hrv_ms       integer,
  stress       integer,

  constraint sleep_records_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint sleep_records_pull_date_key unique (pull_id, date),

  -- Bounds come from the page's own copy: sleep score is "0-100", the stage
  -- percentages are shares of the night.
  constraint sleep_records_score_range   check (score    between 0 and 100),
  constraint sleep_records_deep_range    check (deep_pct between 0 and 100),
  constraint sleep_records_rem_range     check (rem_pct  between 0 and 100),
  constraint sleep_records_awake_non_negative check (awake_s >= 0)
);

create index sleep_records_user_pull_idx on public.sleep_records (user_id, pull_id);

-- GARMIN_DATA.hrv[] -> {date, n, w}. n is nullable in the source (no reading).
create table public.hrv_readings (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid(),
  pull_id        uuid not null,
  date           date not null,
  nightly_ms     integer,
  weekly_avg_ms  integer,

  constraint hrv_readings_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint hrv_readings_pull_date_key unique (pull_id, date),
  constraint hrv_readings_nightly_non_negative check (nightly_ms >= 0),
  constraint hrv_readings_weekly_non_negative  check (weekly_avg_ms >= 0)
);

create index hrv_readings_user_pull_idx on public.hrv_readings (user_id, pull_id);

-- GARMIN_DATA.resp[] -> {date, s}. s is nullable in the source.
create table public.respiration_readings (
  id              bigint generated always as identity primary key,
  user_id         uuid not null default auth.uid(),
  pull_id         uuid not null,
  date            date not null,
  breaths_per_min numeric(4,1),

  constraint respiration_readings_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint respiration_readings_pull_date_key unique (pull_id, date),
  constraint respiration_readings_non_negative check (breaths_per_min >= 0)
);

create index respiration_readings_user_pull_idx
  on public.respiration_readings (user_id, pull_id);

-- GARMIN_DATA.bb[] -> {date, c, d}
create table public.body_battery_days (
  id        bigint generated always as identity primary key,
  user_id   uuid not null default auth.uid(),
  pull_id   uuid not null,
  date      date not null,
  charged   integer,
  drained   integer,

  constraint body_battery_days_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint body_battery_days_pull_date_key unique (pull_id, date),

  -- The page describes these as "points ... out of 100".
  constraint body_battery_days_charged_range check (charged between 0 and 100),
  constraint body_battery_days_drained_range check (drained between 0 and 100)
);

create index body_battery_days_user_pull_idx on public.body_battery_days (user_id, pull_id);

-- GARMIN_DATA.stats[] -> {date, tot, act, steps, p}
create table public.daily_stats (
  id           bigint generated always as identity primary key,
  user_id      uuid not null default auth.uid(),
  pull_id      uuid not null,
  date         date not null,
  total_kcal   integer,
  active_kcal  integer,
  steps        integer,
  is_partial   boolean not null default false,

  constraint daily_stats_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint daily_stats_pull_date_key unique (pull_id, date),
  constraint daily_stats_steps_non_negative check (steps >= 0),
  constraint daily_stats_kcal_non_negative  check (total_kcal >= 0 and active_kcal >= 0)
);

create index daily_stats_user_pull_idx on public.daily_stats (user_id, pull_id);

-- GARMIN_DATA.intensity_weeks[] -> {week_start, mod, vig, total}
-- Only `total` is rendered; mod/vig are kept because they are in the source.
create table public.intensity_weeks (
  id             bigint generated always as identity primary key,
  user_id        uuid not null default auth.uid(),
  pull_id        uuid not null,
  week_start     date not null,
  moderate_min   integer,
  vigorous_min   integer,
  total          integer,

  constraint intensity_weeks_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint intensity_weeks_pull_week_key unique (pull_id, week_start),
  constraint intensity_weeks_minutes_non_negative
    check (moderate_min >= 0 and vigorous_min >= 0 and total >= 0)
);

create index intensity_weeks_user_pull_idx on public.intensity_weeks (user_id, pull_id);

-- GARMIN_DATA.stress_weeks[] -> {week_start, v}
-- ASSUMPTION FLAG: this key is present in the source data but NO chart or tile
-- reads it. It is stored so the import loses nothing; nothing renders it yet.
create table public.stress_weeks (
  id          bigint generated always as identity primary key,
  user_id     uuid not null default auth.uid(),
  pull_id     uuid not null,
  week_start  date not null,
  value       integer,

  constraint stress_weeks_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint stress_weeks_pull_week_key unique (pull_id, week_start)
);

create index stress_weeks_user_pull_idx on public.stress_weeks (user_id, pull_id);

-- meta.missing_days {sleep[], hrv_nightly[], respiration[]} flattened to
-- (metric, date). The page prints these dates as "has no reading, so it's
-- skipped", so the label text depends on them.
-- These could be derived by comparing dates against the tables above; they are
-- kept explicit because the source carries them explicitly.
create table public.pull_missing_days (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid(),
  pull_id  uuid not null,
  metric   text not null,
  date     date not null,

  constraint pull_missing_days_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint pull_missing_days_pull_metric_date_key unique (pull_id, metric, date),
  constraint pull_missing_days_metric_known
    check (metric in ('sleep', 'hrv_nightly', 'respiration'))
);

create index pull_missing_days_user_pull_idx on public.pull_missing_days (user_id, pull_id);

-- meta.partial_days[] -> one row per part-day.
create table public.pull_partial_days (
  id       bigint generated always as identity primary key,
  user_id  uuid not null default auth.uid(),
  pull_id  uuid not null,
  date     date not null,

  constraint pull_partial_days_pull_fk foreign key (pull_id, user_id)
    references public.garmin_pulls (id, user_id) on delete cascade,
  constraint pull_partial_days_pull_date_key unique (pull_id, date)
);

create index pull_partial_days_user_pull_idx
  on public.pull_partial_days (user_id, pull_id);
