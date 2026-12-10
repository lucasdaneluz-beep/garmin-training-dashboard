// ============================================================================
// format.js - number and date helpers, lifted unchanged from the original page.
// Pure functions, no DOM, no data access. Safe to unit test.
// ============================================================================

export const dt = (s) => new Date(s + 'T00:00:00Z');
export const iso = (d) => d.toISOString().slice(0, 10);

export const shift = (s, n) => {
  const d = dt(s);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
};

export const fmtD = (s) =>
  dt(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export const r1 = (x) => (x === null || x === undefined ? null : Math.round(x * 10) / 10);
export const r2 = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);
export const int = (x) => Math.round(x).toLocaleString('en-GB');

// Inclusive date-range test on ISO strings, which sort lexicographically.
export const inW = (d, a, b) => d >= a && d <= b;

// Pluck one field for rows inside an inclusive ISO date window.
export function vals(rows, field, a, b) {
  return rows
    .filter((r) => inW(r.date, a, b))
    .map((r) => r[field])
    .filter((x) => x !== null && x !== undefined);
}

export function mean(a) {
  const v = a.filter((x) => x !== null && x !== undefined);
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
}

export function sd(a) {
  const v = a.filter((x) => x != null && isFinite(x));
  if (v.length < 3) return null;
  const m = v.reduce((s, x) => s + x, 0) / v.length;
  return Math.sqrt(v.reduce((s, x) => s + (x - m) * (x - m), 0) / (v.length - 1));
}

// Which activity types count as running for volume purposes.
export const RUN_TYPES = new Set(['running', 'treadmill']);

// Small DOM helper used by the view modules.
export const el = (t, c, h) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (h !== undefined) e.innerHTML = h;
  return e;
};

// A figure computed from no data can stringify as null/undefined/NaN. Show a dash.
export const dashEmpty = (html) => html.replace(/\b(null|undefined|NaN)\b/g, '–');

// "10 Dec 13:32" in the viewer's local time, or null when the stamp is missing or unreadable.
export function fmtStamp(ts) {
  const d = ts ? new Date(ts) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const date = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${date} ${time}`;
}
