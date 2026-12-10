import { el, int, fmtD, dashEmpty } from './format.js';

// "Today so far" box for the Steps and Calories tabs. Today is a part-day, so the
// charts and averages leave it out; this shows it on its own, clearly marked.
// Returns null when the pull has no part-day row.
export function buildTodayBox(D, kind) {
  const row = D.stats.filter((r) => r.p).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (!row) return null;
  const n = (v) => (v == null || !Number.isFinite(Number(v)) ? '–' : int(v));
  const main = kind === 'steps' ? n(row.steps) : n(row.tot);
  const unit = kind === 'steps' ? 'steps' : 'kcal';
  const extra = kind === 'steps' ? '' : `<span>${n(row.act)} kcal active</span>`;
  const box = el('section', 'today-box');
  box.setAttribute('aria-label', "Today's figures so far");
  box.innerHTML = dashEmpty(`<div class="today-head"><span class="today-label">Today so far</span><span class="today-pill">Partial day</span></div>
    <div class="today-main"><strong>${main}</strong><span>${unit}</span></div>
    <div class="today-note"><span>${fmtD(row.date)}</span>${extra}<span>Still counting, so it is left out of the charts and averages.</span></div>`);
  return box;
}
