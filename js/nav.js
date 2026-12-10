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
  return `<b>${M.athlete}</b>${M.device ? ' &middot; ' + M.device : ''}<br>${RANGE28} &middot; pulled ${fmtD(M.pulled)}`;
}

export function buildFooter(meta) {
  return `Every figure here was read from Garmin Connect on ${fmtD(meta.pulled)}.
    Anything the watch doesn’t measure is left out of the data rather than estimated.`;
}
