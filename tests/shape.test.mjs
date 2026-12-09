#!/usr/bin/env node
// ============================================================================
// tests/shape.test.mjs
//
// Guards the highest-risk seam in the app: the mapping between database rows and
// the GARMIN_DATA shape the view modules were written against.
//
// It simulates what the SQL in 0003_functions.sql would store from data/seed.json,
// maps those rows back with toGarminData(), and asserts the result is identical
// to the file the original page shipped with. If a column is renamed or a number
// is coerced wrongly, this fails instead of the dashboard silently rendering a
// string as a number.
//
//   npm run test:shape
// ============================================================================

import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { toGarminData } from '../js/data-shape.js';
import { computeWindows } from '../js/windows.js';

const seed = JSON.parse(await readFile(new URL('../data/seed.json', import.meta.url), 'utf8'));

// Mirrors the insert ... select mapping in supabase/migrations/0003_functions.sql.
const pull = {
  athlete: seed.meta.athlete,
  device: seed.meta.device,
  pulled: seed.meta.pulled,
  window_start: seed.meta.window_start,
  window_end: seed.meta.window_end,
  weekly_target_km_low: seed.meta.weekly_target_km[0],
  weekly_target_km_high: seed.meta.weekly_target_km[1],
  race_date: seed.meta.race_date,
  injuries: seed.meta.injuries,
  vo2max_latest: seed.meta.vo2max.latest,
  vo2max_first: seed.meta.vo2max.first,
  vo2max_first_date: seed.meta.vo2max.first_date,
  vo2max_last_change_date: seed.meta.vo2max.last_change_date,
  vo2max_profile: seed.meta.vo2max.profile,
  race_prediction_5k: seed.meta.race_predictions['5K'],
  race_prediction_10k: seed.meta.race_predictions['10K'],
  race_prediction_half_marathon: seed.meta.race_predictions.half_marathon,
  race_prediction_marathon: seed.meta.race_predictions.marathon,
  hrv_status_latest: seed.meta.hrv_status_latest,
  first_activity_on_record: seed.meta.first_activity_on_record,
  unavailable: seed.meta.unavailable,
};

const rows = {
  activities: seed.activities.map((a) => ({ ...a })),
  sleep: seed.sleep.map((s) => ({
    date: s.date,
    hours: s.h,
    score: s.score,
    deep_pct: s.deep,
    rem_pct: s.rem,
    awake_s: s.awake_s,
    resting_hr: s.rhr,
    hrv_ms: s.hrv,
    stress: s.stress,
  })),
  hrv: seed.hrv.map((r) => ({ date: r.date, nightly_ms: r.n, weekly_avg_ms: r.w })),
  resp: seed.resp.map((r) => ({ date: r.date, breaths_per_min: r.s })),
  bb: seed.bb.map((r) => ({ date: r.date, charged: r.c, drained: r.d })),
  stats: seed.stats.map((r) => ({
    date: r.date,
    total_kcal: r.tot,
    active_kcal: r.act,
    steps: r.steps,
    is_partial: r.p,
  })),
  intensity: seed.intensity_weeks.map((r) => ({
    week_start: r.week_start,
    moderate_min: r.mod,
    vigorous_min: r.vig,
    total: r.total,
  })),
  stress: seed.stress_weeks.map((r) => ({ week_start: r.week_start, value: r.v })),
  missing: Object.entries(seed.meta.missing_days).flatMap(([metric, dates]) =>
    dates.map((date) => ({ metric, date }))
  ),
  partial: seed.meta.partial_days.map((date) => ({ date })),
};

const roundTripped = toGarminData(pull, rows);

let failed = 0;
const check = (name, fn) => {
  try {
    fn();
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.log(`  FAIL  ${name}\n        ${err.message.split('\n')[0]}`);
  }
};

console.log('shape round-trip: seed.json -> rows -> GARMIN_DATA');
check('round-trips to the original object exactly', () => assert.deepEqual(roundTripped, seed));

console.log('\nderived figures (computeWindows on the round-tripped object)');
const ctx = computeWindows(roundTripped, roundTripped.meta.window_end);
console.log(`  window        ${ctx.RANGE7} / 28-day ${ctx.RANGE28}`);
console.log(`  runs          ${ctx.runs.length}, longest ${ctx.longest} km`);
console.log(`  volume        7-day ${ctx.vol7.toFixed(4)} km, 4-wk avg ${ctx.volWeekAvg.toFixed(4)} km`);
console.log(`  acwr          ${ctx.acwr === null ? 'n/a' : ctx.acwr.toFixed(4)}`);
console.log(`  cover days    ${ctx.coverDays}`);
console.log(`  latest hrv    ${ctx.latest.hrv.n} ms, sleep ${ctx.latest.sleep.h} h, bb ${ctx.latest.bb.c}/${ctx.latest.bb.d}`);

// Anchored by recomputing the same figure straight from the seed, so a
// regression in the arithmetic shows up here rather than as a wrong number on
// screen. The 7-day window runs 3 Dec - 9 Dec.
const RUN = new Set(['running', 'treadmill']);
const expected7 = seed.activities
  .filter((a) => RUN.has(a.type) && a.date >= '2026-12-03' && a.date <= '2026-12-09')
  .reduce((s, a) => s + a.km, 0);

check(`7-day volume matches a direct recount (${expected7.toFixed(2)} km)`, () =>
  assert.equal(Math.round(ctx.vol7 * 10000), Math.round(expected7 * 10000))
);
check('longest run matches the page (10.17 km)', () => assert.equal(Math.round(ctx.longest * 100) / 100, 10.17));
check('acwr is computable and finite', () => assert.ok(ctx.acwr !== null && isFinite(ctx.acwr)));
check('activity rows plus type filter gives 16 runs', () =>
  assert.equal(ctx.runs.length, seed.activities.filter((a) => RUN.has(a.type)).length)
);

console.log(failed === 0 ? '\nok' : `\n${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
