// ============================================================================
// data-shape.js - rebuilds the GARMIN_DATA object the view modules expect, out
// of the rows the database returns.
//
// Why this exists: every view module was written against one flat JS object with
// short keys (h, dur_s, n, w, c, d, tot, act, p). Rather than rewrite 700 lines
// of presentation code to talk to tables, the rows are mapped back to that shape
// at the boundary. There is exactly one place to change if a column is renamed.
//
// PostgREST returns `numeric` columns as strings, so every numeric field is
// coerced here. Skipping that turns `s + x.km` into string concatenation.
// ============================================================================

const num = (v) => (v === null || v === undefined ? null : Number(v));
const numOr = (v, fallback) => (v === null || v === undefined ? fallback : Number(v));

const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

export function toGarminData(pull, rows) {
  const meta = {
    athlete: pull.athlete,
    device: pull.device,
    pulled: pull.pulled,
    // When this pull was saved (garmin_pulls.created_at, already loaded). Used for "last updated".
    ...(pull.created_at ? { pulled_at: pull.created_at } : {}),
    window_start: pull.window_start,
    window_end: pull.window_end,
    weekly_target_km: [numOr(pull.weekly_target_km_low, 0), numOr(pull.weekly_target_km_high, 0)],
    race_date: pull.race_date,
    injuries: pull.injuries,
    vo2max: {
      latest: num(pull.vo2max_latest),
      first: num(pull.vo2max_first),
      first_date: pull.vo2max_first_date,
      last_change_date: pull.vo2max_last_change_date,
      profile: num(pull.vo2max_profile),
    },
    race_predictions: {
      '5K': pull.race_prediction_5k,
      '10K': pull.race_prediction_10k,
      half_marathon: pull.race_prediction_half_marathon,
      marathon: pull.race_prediction_marathon,
    },
    hrv_status_latest: pull.hrv_status_latest,
    first_activity_on_record: pull.first_activity_on_record,
    unavailable: pull.unavailable || [],
    missing_days: { sleep: [], hrv_nightly: [], respiration: [] },
    partial_days: [],
  };

  for (const r of rows.missing) {
    if (meta.missing_days[r.metric]) meta.missing_days[r.metric].push(r.date);
  }
  for (const k of Object.keys(meta.missing_days)) meta.missing_days[k].sort();

  meta.partial_days = rows.partial.map((r) => r.date).sort();

  return {
    meta,
    activities: rows.activities
      .slice()
      .sort(byDate)
      .map((a) => ({
        date: a.date,
        type: a.type,
        km: numOr(a.km, 0),
        dur_s: numOr(a.dur_s, 0),
        hr: a.hr,
        cal: a.cal,
      })),

    sleep: rows.sleep
      .slice()
      .sort(byDate)
      .map((s) => ({
        date: s.date,
        h: num(s.hours),
        score: s.score,
        deep: num(s.deep_pct),
        rem: num(s.rem_pct),
        awake_s: s.awake_s,
        rhr: s.resting_hr,
        hrv: s.hrv_ms,
        stress: s.stress,
        ...(s.stages ? { stages: s.stages } : {}),
      })),

    hrv: rows.hrv
      .slice()
      .sort(byDate)
      .map((r) => ({ date: r.date, n: r.nightly_ms, w: r.weekly_avg_ms })),

    resp: rows.resp
      .slice()
      .sort(byDate)
      .map((r) => ({ date: r.date, s: num(r.breaths_per_min) })),

    bb: rows.bb
      .slice()
      .sort(byDate)
      .map((r) => ({ date: r.date, c: r.charged, d: r.drained })),

    stats: rows.stats
      .slice()
      .sort(byDate)
      .map((r) => ({
        date: r.date,
        tot: r.total_kcal,
        act: r.active_kcal,
        steps: r.steps,
        p: r.is_partial,
        ...(r.step_goal ? { goal: r.step_goal } : {}),
      })),

    intensity_weeks: rows.intensity
      .slice()
      .sort((a, b) => (a.week_start < b.week_start ? -1 : 1))
      .map((r) => ({ week_start: r.week_start, mod: r.moderate_min, vig: r.vigorous_min, total: r.total })),

    stress_weeks: rows.stress
      .slice()
      .sort((a, b) => (a.week_start < b.week_start ? -1 : 1))
      .map((r) => ({ week_start: r.week_start, v: r.value })),
  };
}
