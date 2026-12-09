// ============================================================================
// windows.js - turns a GARMIN_DATA-shaped object plus a chosen end date into
// every derived figure the view modules need.
//
// This is the same arithmetic as computeWindows() in the original page, moved
// out of module-level variables into one returned object so the views can be
// pure functions of their input.
// ============================================================================

import { iso, shift, fmtD, inW, RUN_TYPES } from './format.js';

export function computeWindows(D, endDate) {
  const END = endDate;
  const S7 = shift(END, -6);
  const S28 = shift(END, -27);
  const RANGE7 = fmtD(S7) + ' - ' + fmtD(END);
  const RANGE28 = fmtD(S28) + ' - ' + fmtD(END);

  const runs = D.activities.filter((a) => RUN_TYPES.has(a.type));

  const kmBetween = (a, b) => runs.filter((x) => inW(x.date, a, b)).reduce((s, x) => s + x.km, 0);
  const nRuns = (a, b) => runs.filter((x) => inW(x.date, a, b)).length;

  // Four 7-day blocks ending on END, newest first.
  const blocks = [];
  for (let i = 0; i < 4; i++) {
    const b = shift(END, -7 * i);
    const a = shift(b, -6);
    blocks.push({ a, b, km: kmBetween(a, b), n: nRuns(a, b), label: fmtD(a) + ' - ' + fmtD(b) });
  }

  const vol7 = blocks[0].km;
  const vol28 = kmBetween(S28, END);
  const volWeekAvg = vol28 / 4;

  // Acute:chronic workload ratio, worked out from run distances rather than
  // taken from Garmin (the original page says the same in its own copy).
  const acwr = volWeekAvg > 0 ? vol7 / volWeekAvg : null;

  const win = runs.filter((x) => inW(x.date, S28, END)).map((x) => x.km);
  const longest = win.length ? Math.max(...win) : null;

  // Part-days are excluded from steps/calories but not from the raw arrays.
  const fullStats = D.stats.filter((r) => !r.p);

  const latest = {
    hrv: D.hrv.find((r) => r.date === END) || {},
    sleep: D.sleep.find((r) => r.date === END) || {},
    resp: D.resp.find((r) => r.date === END) || {},
    bb: D.bb.find((r) => r.date === END) || {},
  };

  const firsts = [D.activities, D.sleep, D.hrv, D.resp, D.bb, D.stats]
    .map((a) => (a.length ? a[0].date : null))
    .filter(Boolean);
  const firstData = firsts.sort()[0];

  const from = S28 > firstData ? S28 : firstData;
  const coverDays = Math.round((Date.parse(END) - Date.parse(from)) / 86400000) + 1;

  return {
    D,
    END,
    S7,
    S28,
    RANGE7,
    RANGE28,
    runs,
    kmBetween,
    nRuns,
    blocks,
    vol7,
    vol28,
    volWeekAvg,
    acwr,
    longest,
    fullStats,
    latest,
    firstData,
    coverDays,
  };
}

// The week buttons shown above the dashboard: one per 7-day window that fits
// inside the pull's own window.
export function weekOptions(meta) {
  const opts = [];
  let e = meta.window_end;
  while (shift(e, -6) >= meta.window_start) {
    opts.push(e);
    e = shift(e, -7);
  }
  return opts;
}

export { iso, shift, fmtD };
