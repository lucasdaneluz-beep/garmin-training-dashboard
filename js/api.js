// ============================================================================
// api.js - the only module that talks to the database.
//
// Every call here is a parameterised request: supabase-js sends the filters as
// bound PostgREST parameters, and the RPC argument is passed as a jsonb
// parameter, never interpolated into SQL. Nothing is built by string
// concatenation, so there is no SQL injection seam to get wrong.
//
// Nothing here filters by user_id. It does not need to, and it deliberately
// does not try: RLS is the thing that restricts rows. Adding `user_id = me` in
// the client would give the false impression that the client is the guard.
// ============================================================================

import { requireClient } from './supabase.js';
import { toGarminData } from './data-shape.js';

// key on the GARMIN_DATA object -> table it comes from -> columns to select.
// Only the columns the page actually reads are selected.
const CHILD_QUERIES = [
  ['activities', 'activities', 'date,type,km,dur_s,hr,cal'],
  ['sleep', 'sleep_records', 'date,hours,score,deep_pct,rem_pct,awake_s,resting_hr,hrv_ms,stress,stages'],
  ['hrv', 'hrv_readings', 'date,nightly_ms,weekly_avg_ms'],
  ['resp', 'respiration_readings', 'date,breaths_per_min'],
  ['bb', 'body_battery_days', 'date,charged,drained'],
  ['stats', 'daily_stats', 'date,total_kcal,active_kcal,steps,is_partial,step_goal'],
  ['intensity', 'intensity_weeks', 'week_start,moderate_min,vigorous_min,total'],
  ['stress', 'stress_weeks', 'week_start,value'],
  ['missing', 'pull_missing_days', 'metric,date'],
  ['partial', 'pull_partial_days', 'date'],
];

/**
 * The active pull for the signed-in user, in the GARMIN_DATA shape the view
 * modules expect. Returns null when the account has no import yet.
 *
 * The pull id is read from the parent row first and every child query is then
 * scoped to it. A pull id belonging to someone else cannot be substituted here
 * to widen the result: the child policies check ownership and the composite
 * foreign key makes such a row impossible to exist.
 */
export async function loadDashboard() {
  const client = requireClient();

  const { data: pull, error: pullError } = await client
    .from('garmin_pulls')
    .select('*')
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (pullError) throw new Error('Could not load the active pull: ' + pullError.message);
  if (!pull) return null;

  const entries = await Promise.all(
    CHILD_QUERIES.map(async ([key, table, columns]) => {
      const { data, error } = await client
        .from(table)
        .select(columns)
        .eq('pull_id', pull.id);

      if (error) throw new Error(`Could not load ${key}: ${error.message}`);
      return [key, data || []];
    })
  );

  return toGarminData(pull, Object.fromEntries(entries));
}

/**
 * Write one GARMIN_DATA payload into the account and make it the active pull.
 *
 * One round trip, one transaction: the RPC in
 * supabase/migrations/0003_functions.sql runs SECURITY INVOKER, so each insert
 * inside it is still filtered by the caller's RLS policies.
 */
export async function importPull(payload) {
  const client = requireClient();
  const { data, error } = await client.rpc('import_garmin_pull', { payload });
  if (error) throw new Error(error.message);
  return data;
}

/** How many imports the account holds, for the readout under the paste box. */
export async function countPulls() {
  const client = requireClient();
  const { count, error } = await client
    .from('garmin_pulls')
    .select('id', { count: 'exact', head: true });
  if (error) throw new Error(error.message);
  return count ?? 0;
}

/**
 * Ask the garmin-refresh edge function to pull from Garmin and import it.
 * The user's session JWT is attached by supabase-js. Resolves to
 * { counts } or throws an Error whose message is safe to show.
 */
export async function refreshFromGarmin() {
  const client = requireClient();
  const { data, error } = await client.functions.invoke('garmin-refresh', { body: { days: 28 } });
  if (error) {
    let detail = null;
    try { detail = await error.context.json(); } catch { /* not JSON: network or relay failure */ }
    if (detail && detail.message) throw Object.assign(new Error(detail.message), { code: detail.error });
    throw Object.assign(new Error('Could not reach the refresh service. Check your connection and try again.'), { code: 'network' });
  }
  return data;
}

/**
 * When the Garmin MCP token stops working. Resolves to an ISO string, or null
 * when unknown. Never throws: a failed check must not get in the way of the page.
 */
export async function garminTokenExpiry() {
  try {
    const { data, error } = await requireClient().functions.invoke('garmin-refresh', { body: { check: true } });
    return error ? null : (data && data.token_expires_at) || null;
  } catch {
    return null;
  }
}
