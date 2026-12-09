-- ============================================================================
-- 0002_rls.sql
--
-- Row Level Security for every table that holds user data.
--
-- Model: every table has a user_id uuid that defaults to auth.uid() and
-- cascades from auth.users. Each table gets exactly four policies, named
-- <table>_<verb>_own:
--
--   <table>_select_own  FOR SELECT  USING (own)
--   <table>_insert_own  FOR INSERT  WITH CHECK (own)
--   <table>_update_own  FOR UPDATE  USING (own) WITH CHECK (own)
--   <table>_delete_own  FOR DELETE  USING (own)
--
-- For the child tables "own" is belt and braces:
--   user_id = auth.uid() AND the parent pull is also owned by auth.uid()
--
-- The EXISTS clause is redundant on top of the composite foreign key from
-- 0001 (a child row physically cannot reference a pull whose user_id differs),
-- but it is kept because RLS is the thing being audited here, not the FK.
--
-- Notes:
--   * (select auth.uid()) rather than auth.uid() so Postgres evaluates it once
--     per statement instead of once per row.
--   * Every policy is TO authenticated, so the anon key sees nothing at all
--     even before RLS predicates are evaluated.
--   * No policy uses a SECURITY DEFINER helper, so nothing bypasses RLS.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Enable RLS
-- ---------------------------------------------------------------------------
alter table public.garmin_pulls            enable row level security;
alter table public.activities              enable row level security;
alter table public.sleep_records           enable row level security;
alter table public.hrv_readings            enable row level security;
alter table public.respiration_readings    enable row level security;
alter table public.body_battery_days       enable row level security;
alter table public.daily_stats             enable row level security;
alter table public.intensity_weeks         enable row level security;
alter table public.stress_weeks            enable row level security;
alter table public.pull_missing_days       enable row level security;
alter table public.pull_partial_days       enable row level security;

-- ---------------------------------------------------------------------------
-- Privileges. RLS is the gate, but only grant the verbs we actually want.
-- anon gets nothing: an unauthenticated request must not even reach a policy.
-- ---------------------------------------------------------------------------
revoke all on
  public.garmin_pulls,
  public.activities,
  public.sleep_records,
  public.hrv_readings,
  public.respiration_readings,
  public.body_battery_days,
  public.daily_stats,
  public.intensity_weeks,
  public.stress_weeks,
  public.pull_missing_days,
  public.pull_partial_days
from anon;

grant select, insert, update, delete on
  public.garmin_pulls,
  public.activities,
  public.sleep_records,
  public.hrv_readings,
  public.respiration_readings,
  public.body_battery_days,
  public.daily_stats,
  public.intensity_weeks,
  public.stress_weeks,
  public.pull_missing_days,
  public.pull_partial_days
to authenticated;

-- ---------------------------------------------------------------------------
-- garmin_pulls  (root table: ownership is just user_id)
-- ---------------------------------------------------------------------------
create policy garmin_pulls_select_own
  on public.garmin_pulls for select to authenticated
  using (user_id = (select auth.uid()));

create policy garmin_pulls_insert_own
  on public.garmin_pulls for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy garmin_pulls_update_own
  on public.garmin_pulls for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy garmin_pulls_delete_own
  on public.garmin_pulls for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- activities
-- ---------------------------------------------------------------------------
create policy activities_select_own
  on public.activities for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = activities.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy activities_insert_own
  on public.activities for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = activities.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy activities_update_own
  on public.activities for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = activities.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = activities.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy activities_delete_own
  on public.activities for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = activities.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- sleep_records
-- ---------------------------------------------------------------------------
create policy sleep_records_select_own
  on public.sleep_records for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = sleep_records.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy sleep_records_insert_own
  on public.sleep_records for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = sleep_records.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy sleep_records_update_own
  on public.sleep_records for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = sleep_records.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = sleep_records.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy sleep_records_delete_own
  on public.sleep_records for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = sleep_records.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- hrv_readings
-- ---------------------------------------------------------------------------
create policy hrv_readings_select_own
  on public.hrv_readings for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = hrv_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy hrv_readings_insert_own
  on public.hrv_readings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = hrv_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy hrv_readings_update_own
  on public.hrv_readings for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = hrv_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = hrv_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy hrv_readings_delete_own
  on public.hrv_readings for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = hrv_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- respiration_readings
-- ---------------------------------------------------------------------------
create policy respiration_readings_select_own
  on public.respiration_readings for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = respiration_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy respiration_readings_insert_own
  on public.respiration_readings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = respiration_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy respiration_readings_update_own
  on public.respiration_readings for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = respiration_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = respiration_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy respiration_readings_delete_own
  on public.respiration_readings for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = respiration_readings.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- body_battery_days
-- ---------------------------------------------------------------------------
create policy body_battery_days_select_own
  on public.body_battery_days for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = body_battery_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy body_battery_days_insert_own
  on public.body_battery_days for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = body_battery_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy body_battery_days_update_own
  on public.body_battery_days for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = body_battery_days.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = body_battery_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy body_battery_days_delete_own
  on public.body_battery_days for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = body_battery_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- daily_stats
-- ---------------------------------------------------------------------------
create policy daily_stats_select_own
  on public.daily_stats for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = daily_stats.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy daily_stats_insert_own
  on public.daily_stats for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = daily_stats.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy daily_stats_update_own
  on public.daily_stats for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = daily_stats.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = daily_stats.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy daily_stats_delete_own
  on public.daily_stats for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = daily_stats.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- intensity_weeks
-- ---------------------------------------------------------------------------
create policy intensity_weeks_select_own
  on public.intensity_weeks for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = intensity_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy intensity_weeks_insert_own
  on public.intensity_weeks for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = intensity_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy intensity_weeks_update_own
  on public.intensity_weeks for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = intensity_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = intensity_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy intensity_weeks_delete_own
  on public.intensity_weeks for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = intensity_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- stress_weeks
-- ---------------------------------------------------------------------------
create policy stress_weeks_select_own
  on public.stress_weeks for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = stress_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy stress_weeks_insert_own
  on public.stress_weeks for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = stress_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy stress_weeks_update_own
  on public.stress_weeks for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = stress_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = stress_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy stress_weeks_delete_own
  on public.stress_weeks for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = stress_weeks.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- pull_missing_days
-- ---------------------------------------------------------------------------
create policy pull_missing_days_select_own
  on public.pull_missing_days for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_missing_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy pull_missing_days_insert_own
  on public.pull_missing_days for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_missing_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy pull_missing_days_update_own
  on public.pull_missing_days for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_missing_days.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_missing_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy pull_missing_days_delete_own
  on public.pull_missing_days for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_missing_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- pull_partial_days
-- ---------------------------------------------------------------------------
create policy pull_partial_days_select_own
  on public.pull_partial_days for select to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_partial_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy pull_partial_days_insert_own
  on public.pull_partial_days for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_partial_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy pull_partial_days_update_own
  on public.pull_partial_days for update to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_partial_days.pull_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_partial_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );

create policy pull_partial_days_delete_own
  on public.pull_partial_days for delete to authenticated
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.garmin_pulls p
      where p.id = pull_partial_days.pull_id
        and p.user_id = (select auth.uid())
    )
  );
