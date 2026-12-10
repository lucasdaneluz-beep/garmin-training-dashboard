// ============================================================================
// verdict.js - the summary block at the top of the page, lifted from
// buildVerdict() in the original. Returns a DOM node with the --vc custom
// property set, which is what colours the left edge and the dot.
// ============================================================================

import { ring } from './rings.js';
import { el, mean, vals, fmtD } from './format.js';

export function buildVerdict(ctx) {
  const { D, M, S7, S28, END, firstData, coverDays, vol7, acwr, latest } = ctx;

  const hrv7 = mean(vals(D.hrv, 'n', S7, END));
  const hrv28 = mean(vals(D.hrv, 'n', S28, END));

  const band = acwr === null ? 'none' : acwr < 0.85 ? 'low' : acwr <= 1.3 ? 'ok' : 'high';
  const hrvWord = hrv7 === null || hrv28 === null ? 'unknown' : hrv7 - hrv28 > 1 ? 'climbing' : hrv28 - hrv7 > 1 ? 'falling' : 'flat';

  const head =
    band === 'low'
      ? "Recovery's strong. Volume's the problem."
      : band === 'high'
        ? "Load's jumped. That's the thing to watch this week."
        : band === 'ok'
          ? 'Load and recovery both look balanced, so train as planned.'
          : 'Not enough running in this window to read load.';

  const loadWord = band === 'low' ? 'falling' : band === 'high' ? 'jumped' : band === 'ok' ? 'steady' : 'unclear';
  const cover =
    S28 < firstData
      ? `<p style="margin-top:9px;color:var(--warning)">Worth knowing. This 28-day window starts ${fmtD(S28)}, before your data begins on ${fmtD(firstData)}, so the 28-day figures below cover ${coverDays} days rather than 28.</p>`
      : '';

  const v = el('div', 'verdict');
  v.id = 'verdict';
  v.style.setProperty('--vc', band === 'ok' ? 'var(--good)' : 'var(--warning)');
  v.innerHTML = `<div class="vhead"><span class="dot"></span>${head}</div>${cover}`;

  // The headline says it; the figures behind it are rings rather than paragraphs.
  const lo = M.weekly_target_km[0], hi = M.weekly_target_km[1];
  const rings = el('div', 'verdict-rings');
  rings.append(
    ring({ icon: 'steps', color: '--series-1', value: vol7, goal: lo, unit: 'km', decimals: 1, label: 'Run, last 7 days', noun: 'Running, last 7 days', goalText: `Target ${lo}-${hi} km` }),
    ring({ icon: 'gauge', color: '--series-3', value: acwr, goal: 1, unit: '×', decimals: 2, label: 'Load vs 4-wk avg', noun: 'Training load against 4-week average', goalText: `Load ${loadWord}`, tip: '1.0× is steady' }),
    ring({ icon: 'heart', color: '--series-2', value: latest.hrv.n ?? null, goal: hrv28, unit: 'ms', label: 'HRV last night', noun: 'Overnight HRV last night', goalText: hrv28 === null ? '' : `28-day avg ${Math.round(hrv28)}`, goalNote: '28-day average' }),
    ring({ icon: 'moon', color: '--series-1', value: latest.sleep.score ?? null, goal: 100, label: 'Sleep score', noun: 'Sleep score last night', goalText: 'Out of 100' })
  );
  v.append(rings);
  return v;
}
