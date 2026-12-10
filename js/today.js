import { el, fmtD, fmtStamp, int, mean, vals } from './format.js';
import { GOALS, ring, num } from './rings.js';

// Ring boxes for the Steps, Calories and Body Battery tabs.
//  steps / calories: "Today so far" (a part-day, so it is left out of charts and
//  averages) next to the latest complete day. Body Battery: last night's charged
//  and drained. Everything reads the rows the refresh already fetches.
export function buildRingBox(ctx, kind) {
  const { D, fullStats, S28, END } = ctx;
  const DAY = ctx.DAY || END;
  const box = el('section', 'today-box');

  if (kind === 'bb') {
    const row = D.bb.find((r) => r.date === DAY) || {};
    box.setAttribute('aria-label', 'Body Battery, latest night');
    box.innerHTML = `<div class="today-head"><span class="today-label">${DAY === ctx.M.window_end ? 'Latest night' : fmtD(DAY)}</span></div>`;
    const row2 = el('div', 'rings-row');
    row2.append(
      ring({ icon: 'battery', color: '--series-2', value: row.c, goal: GOALS.bbMax, label: 'Charged', noun: 'Body Battery charged', goalText: 'Out of 100' }),
      ring({ icon: 'battery', color: '--series-3', value: row.d, goal: GOALS.bbMax, label: 'Drained', noun: 'Body Battery drained', goalText: 'Out of 100' })
    );
    box.append(row2, el('div', 'today-note', row.date ? fmtD(row.date) : 'No Body Battery data for ' + fmtD(DAY) + '.'));
    return box;
  }

  const steps = kind === 'steps';
  const field = steps ? 'steps' : 'tot';
  const icon = steps ? 'steps' : 'flame';
  const color = steps ? '--series-1' : '--series-3';
  const name = steps ? 'Steps' : 'Calories burned';
  const unit = steps ? 'steps' : 'kcal';
  // Steps: Garmin's own goal for that day (it adapts), falling back to a fixed 10,000 when the pull has none.
  // Calories has no goal in the data: measure against the 28-day average of complete days.
  const avg = mean(vals(fullStats, field, S28, END));
  const calGoal = num(avg);
  const goalFor = (row) => (steps ? num(row && row.goal) ?? GOALS.steps : calGoal);
  const goalTextFor = (row) => {
    if (steps) return num(row && row.goal) ? `Garmin goal ${int(row.goal)}` : `Goal ${int(GOALS.steps)}`;
    return calGoal ? `28-day avg ${int(calGoal)}` : '';
  };
  const goalNote = steps ? '' : '28-day average';

  const sel = D.stats.find((r) => r.date === DAY);
  const isToday = !!(sel && sel.p);
  const full = isToday ? fullStats.filter((r) => r.date < DAY).slice(-1)[0] : sel;

  box.setAttribute('aria-label', `${name}: ${isToday ? 'today so far and latest full day' : fmtD(DAY)}`);
  const stamp = isToday ? fmtStamp(ctx.M.pulled_at) : null;
  box.innerHTML = `<div class="today-head"><span class="today-label">${isToday ? 'Today so far' : fmtD(DAY)}</span>${stamp ? `<span class="today-stamp">last updated: ${stamp}</span>` : ''}</div>`;
  const rowEl = el('div', 'rings-row');
  if (isToday)
    rowEl.append(ring({ icon, color, value: sel[field], goal: goalFor(sel), unit, label: 'Today so far', noun: `${name} today`, goalText: goalTextFor(sel), goalNote, tip: stamp ? `Last updated: ${stamp}` : '' }));
  rowEl.append(ring({ icon, color, value: full ? full[field] : null, goal: goalFor(full), unit, label: isToday ? 'Latest full day' : fmtD(DAY), noun: isToday ? `${name}, latest full day` : `${name}, ${fmtD(DAY)}`, goalText: goalTextFor(full), goalNote, tip: full ? fmtD(full.date) : '' }));
  box.append(rowEl);

  if (!steps && isToday && num(sel.act) !== null) box.append(el('div', 'today-note', `${int(sel.act)} kcal active so far`));
  else if (!steps && sel && num(sel.act) !== null) box.append(el('div', 'today-note', `${int(sel.act)} kcal active`));
  return box;
}
