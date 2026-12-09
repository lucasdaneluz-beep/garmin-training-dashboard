// ============================================================================
// nav.js - the header line, footer line and week selector buttons.
// buildWeekbar() and buildHeader()/buildFooter() are lifted from the original
// page; the only change is that the click handler is passed in.
// ============================================================================

import { el, fmtD, shift } from './format.js';
import { weekOptions } from './windows.js';

export function buildWeekbar(meta, currentEnd, onSelect) {
  const wb = el('div', 'weekbar');
  wb.id = 'weekbar';
  wb.append(el('span', 'wklabel', 'Week covered'));

  weekOptions(meta).forEach((o, i) => {
    const b = el('button', 'wk' + (o === currentEnd ? ' on' : ''), fmtD(shift(o, -6)) + ' - ' + fmtD(o) + (i === 0 ? ' (latest)' : ''));
    b.addEventListener('click', () => onSelect(o));
    wb.append(b);
  });

  return wb;
}

export function buildSubtitle(ctx) {
  const { M, END, RANGE28 } = ctx;
  return `<b>${M.athlete}</b> &middot; ${M.device} &middot; 28 days to ${fmtD(END)} (<b>${RANGE28}</b>)
    &middot; pulled ${fmtD(M.pulled)} &middot; target ${M.weekly_target_km[0]}-${M.weekly_target_km[1]} km/wk
    &middot; no race booked yet &middot; injuries, ${M.injuries}`;
}

export function buildFooter(meta) {
  return `Every figure here was read from Garmin Connect on ${fmtD(meta.pulled)}.
    Anything the watch doesn’t measure is left out of the data rather than estimated.`;
}
