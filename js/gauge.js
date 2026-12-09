// ============================================================================
// gauge.js - the bullet gauge under each metric card. Lifted from the original
// page's gauge() function; only the export and the default formatter changed.
//
// The rule the original follows, preserved here: only ONE ideal range exists in
// the data (the weekly km target). Every other gauge bands the runner's own
// 28-day spread, mean +/- one standard deviation, and labels it as that rather
// than dressing it up as an ideal. Nothing here is invented.
// ============================================================================

import { r1, mean, sd } from './format.js';

// metric key -> [low, high], or null for none. All null by default.
// Set a real target here and that metric gets a proper target band instead.
export const IDEAL_RANGES = {
  longest_run_km: null,
  hrv_ms: null,
  sleep_hours: null,
  sleep_score: null,
  awake_min: null,
  deep_pct: null,
  rem_pct: null,
  resting_hr: null,
  respiration: null,
  sleep_stress: null,
  bb_charged: null,
  steps: null,
  calories: null,
  vo2max: null,
};

export function gauge(g) {
  const f = g.fmt || ((v) => r1(v));
  const series = (g.series || []).filter((v) => v != null && isFinite(v));

  let band = g.target || null;
  let bandKind = g.target ? 'target' : null;
  let bandLabel = g.targetLabel || '';

  if (!band && g.usual !== false && series.length >= 3) {
    const m = mean(series);
    const s = sd(series);
    if (s !== null && s > 0) {
      band = [m - s, m + s];
      bandKind = 'usual';
      bandLabel = g.usualLabel || 'Your usual range';
    }
  }

  const dataPts = [...series];
  [g.latest, g.v7, g.v28].forEach((v) => {
    if (v != null && isFinite(v)) dataPts.push(v);
  });

  if (!dataPts.length && !band) {
    return `<div class="norange">No ideal range set in the data, and nothing numeric to plot here.</div>`;
  }

  const nonNeg = dataPts.length ? Math.min(...dataPts) >= 0 : true;
  if (band && nonNeg) band = [Math.max(0, band[0]), band[1]];

  const pts = [...dataPts];
  if (band) pts.push(band[0], band[1]);

  const rawLo = Math.min(...dataPts);
  const rawHi = Math.max(...dataPts);
  let lo = Math.min(...pts);
  let hi = Math.max(...pts);
  if (hi === lo) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.1;
  lo -= pad;
  hi += pad;
  if (nonNeg) lo = Math.max(0, lo);

  const W = 244, H = 40, x0 = 9, x1 = W - 9, ty = 19;
  const X = (v) => x0 + ((v - lo) / (hi - lo)) * (x1 - x0);

  let col = '--series-1';
  let word = '';
  const has = g.latest != null && isFinite(g.latest);

  if (band && has) {
    if (g.latest < band[0]) {
      col = bandKind === 'target' ? '--serious' : '--warning';
      word = bandKind === 'target' ? 'below target' : 'below your usual';
    } else if (g.latest > band[1]) {
      col = '--warning';
      word = bandKind === 'target' ? 'above target' : 'above your usual';
    } else {
      col = bandKind === 'target' ? '--good' : '--series-1';
      word = bandKind === 'target' ? 'inside target' : 'inside your usual range';
    }
  }

  const bandRect = band
    ? `<rect x="${X(band[0]).toFixed(1)}" y="${ty - 8}" width="${Math.max(2.5, X(band[1]) - X(band[0])).toFixed(1)}" height="16" rx="3" fill="var(--band)"/>`
    : '';

  const tick = (v, c) =>
    v == null || !isFinite(v)
      ? ''
      : `<line x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${ty - 9}" y2="${ty + 9}" stroke="var(${c})" stroke-width="2" stroke-linecap="round"/>`;

  const dot = has
    ? `<circle cx="${X(g.latest).toFixed(1)}" cy="${ty}" r="5.5" fill="var(${col})" stroke="var(--surface-1)" stroke-width="2"/>`
    : '';

  const bandTxt = band ? bandLabel : 'No range set in the data';

  const valLine = has
    ? `<div class="gval" style="color:var(${col})">${g.latestLabel || 'Latest'} ${f(g.latest)}${word ? ', ' + word : ''}</div>`
    : `<div class="gval" style="color:var(--ink-2)">No latest reading</div>`;

  const metaBits = [];
  if (g.v7 != null && isFinite(g.v7))
    metaBits.push(`<span><i style="background:var(--series-2)"></i>7-day ${f(g.v7)}</span>`);
  if (g.v28 != null && isFinite(g.v28))
    metaBits.push(`<span><i style="background:var(--ink-2)"></i>28-day ${f(g.v28)}</span>`);
  if (g.delta) metaBits.push(g.delta);
  if (bandKind !== 'target') metaBits.push(`<span style="opacity:.8">no ideal set</span>`);

  const scale = `<span>${f(rawLo)}</span><span class="gband">${bandTxt}</span><span>${f(rawHi)}</span>`;
  const aria = `${g.aria || 'metric'} gauge. Latest ${has ? f(g.latest) : 'none'}${word ? ', ' + word : ''}.`;

  return (
    valLine +
    `<div class="gauge">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${aria}">
      <line x1="${x0}" x2="${x1}" y1="${ty}" y2="${ty}" stroke="var(--grid)" stroke-width="6" stroke-linecap="round"/>
      ${bandRect}${tick(g.v28, '--ink-2')}${tick(g.v7, '--series-2')}${dot}
    </svg>
    <div class="gscale">${scale}</div>
    <div class="gmeta">${metaBits.join('')}</div></div>`
  );
}
