import { el, fmtD, int, mean, vals } from './format.js';
import { GOALS, ring, num } from './rings.js';

// Ring boxes for the Steps, Calories and Body Battery tabs.
//  steps / calories: "Today so far" (a part-day, so it is left out of charts and
//  averages) next to the latest complete day. Body Battery: last night's charged
//  and drained. Everything reads the rows the refresh already fetches.
export function buildRingBox(ctx, kind) {
  const { D, fullStats, S28, END } = ctx;
  const box = el('section', 'today-box');

  if (kind === 'bb') {
    const row = D.bb.filter((r) => r.date <= END && num(r.c) !== null).slice(-1)[0] || D.bb.filter((r) => r.date <= END).slice(-1)[0] || {};
    box.setAttribute('aria-label', 'Body Battery, latest night');
    box.innerHTML = `<div class="today-head"><span class="today-label">Latest night</span></div>`;
    const row2 = el('div', 'rings-row');
    row2.append(
      ring({ icon: 'battery', color: '--series-2', value: row.c, goal: GOALS.bbMax, label: 'Charged', noun: 'Body Battery charged', goalText: 'Out of 100' }),
      ring({ icon: 'battery', color: '--series-3', value: row.d, goal: GOALS.bbMax, label: 'Drained', noun: 'Body Battery drained', goalText: 'Out of 100' })
    );
    box.append(row2, el('div', 'today-note', row.date ? fmtD(row.date) : 'No Body Battery data in this pull.'));
    return box;
  }

  const steps = kind === 'steps';
  const field = steps ? 'steps' : 'tot';
  const icon = steps ? 'steps' : 'flame';
  const color = steps ? '--series-1' : '--series-3';
  const name = steps ? 'Steps' : 'Calories burned';
  const unit = steps ? 'steps' : 'kcal';
  // Calories has no goal in the data: measure against the 28-day average of complete days.
  const avg = mean(vals(fullStats, field, S28, END));
  const goal = steps ? GOALS.steps : num(avg);
  const goalNote = steps ? '' : '28-day average';
  const goalText = steps ? `Goal ${int(GOALS.steps)}` : goal ? `28-day avg ${int(goal)}` : '';

  const today = D.stats.filter((r) => r.p).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const full = fullStats.filter((r) => r.date <= END).slice(-1)[0];

  box.setAttribute('aria-label', `${name}: today so far and latest full day`);
  box.innerHTML = `<div class="today-head"><span class="today-label">${today ? 'Today so far' : 'Latest full day'}</span>${today ? '<span class="today-pill">Partial day</span>' : ''}</div>`;
  const rowEl = el('div', 'rings-row');
  if (today)
    rowEl.append(ring({ icon, color, value: today[field], goal, unit, label: 'Today so far', noun: `${name} today`, goalText, goalNote, tip: 'Partial day, still counting' }));
  rowEl.append(ring({ icon, color, value: full ? full[field] : null, goal, unit, label: 'Latest full day', noun: `${name}, latest full day`, goalText, goalNote, tip: full ? fmtD(full.date) : '' }));
  box.append(rowEl);

  const notes = [];
  if (today) notes.push(fmtD(today.date) + ' is a part-day, so it is left out of the charts and averages.');
  if (!steps && today && num(today.act) !== null) notes.push(`${int(today.act)} kcal active so far today.`);
  if (notes.length) box.append(el('div', 'today-note', notes.join(' ')));
  return box;
}
