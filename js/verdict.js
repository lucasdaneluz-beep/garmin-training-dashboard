// ============================================================================
// verdict.js - the summary block at the top of the page, lifted from
// buildVerdict() in the original. Returns a DOM node with the --vc custom
// property set, which is what colours the left edge and the dot.
// ============================================================================

import { el, r1, r2, mean, vals, inW, fmtD, dashEmpty } from './format.js';

export function buildVerdict(ctx) {
  const { D, M, S7, S28, END, firstData, coverDays, vol7, volWeekAvg, acwr, longest } = ctx;

  const hrv7 = mean(vals(D.hrv, 'n', S7, END));
  const hrv28 = mean(vals(D.hrv, 'n', S28, END));
  const resp7 = mean(vals(D.resp, 's', S7, END));
  const resp28 = mean(vals(D.resp, 's', S28, END));
  const score7 = mean(vals(D.sleep, 'score', S7, END));
  const awake7 = mean(D.sleep.filter((r) => inW(r.date, S7, END)).map((r) => r.awake_s / 60));
  const awake28 = mean(D.sleep.filter((r) => inW(r.date, S28, END)).map((r) => r.awake_s / 60));

  const band = acwr === null ? 'none' : acwr < 0.85 ? 'low' : acwr <= 1.3 ? 'ok' : 'high';
  const hrvWord = hrv7 === null || hrv28 === null ? 'unknown' : hrv7 - hrv28 > 1 ? 'climbing' : hrv28 - hrv7 > 1 ? 'falling' : 'flat';
  const respFlat = resp7 !== null && resp28 !== null && Math.abs(resp7 - resp28) < 0.5;
  const recoveryGood = hrvWord !== 'falling' && respFlat && score7 !== null && score7 >= 80;

  const head =
    band === 'low'
      ? "Recovery's strong. Volume's the problem."
      : band === 'high'
        ? "Load's jumped. That's the thing to watch this week."
        : band === 'ok'
          ? 'Load and recovery both look balanced, so train as planned.'
          : 'Not enough running in this window to read load.';

  const loadWord = band === 'low' ? 'falling' : band === 'high' ? 'jumped' : band === 'ok' ? 'steady' : 'unclear';
  const thin = coverDays < 21;
  const cover =
    S28 < firstData
      ? `<p style="margin-top:9px;color:var(--warning)">Worth knowing. This 28-day window starts ${fmtD(S28)}, before your data begins on ${fmtD(firstData)}, so the 28-day figures below cover ${coverDays} days rather than 28.</p>`
      : '';
  const overtraining = recoveryGood ? 'Nothing there points to overtraining.' : 'That mix is worth a second look before you add load.';

  const gap =
    longest === null
      ? ''
      : `<p><b style="color:var(--ink)">The one real gap is long-run distance.</b> Your longest run in this window is ${r1(longest)} km,
     ${r1((longest / 21.097) * 100)}% of race distance. Garmin's ${M.race_predictions.half_marathon} prediction, as of ${fmtD(M.pulled)},
     comes from VO₂ max, and that can't see it.</p>`;

  const v = el('div', 'verdict');
  v.id = 'verdict';
  v.style.setProperty('--vc', band === 'ok' ? 'var(--good)' : 'var(--warning)');
  v.innerHTML =
    `<div class="vhead"><span class="dot"></span>${head}</div>` +
    `<p>You ran <b style="color:var(--ink)">${r1(vol7)} km</b> in the 7 days to ${fmtD(END)}, against a 4-week average of
     ${r1(volWeekAvg)} km/week and a ${M.weekly_target_km[0]}-${M.weekly_target_km[1]} km target.
     ${acwr === null ? '' : 'That’s ' + r2(acwr) + '× your 4-week average, so load’s ' + loadWord + '.'}
     ${thin ? 'The 4-week figure only draws on ' + coverDays + ' days of data here, so that ratio overstates things.' : ''}</p>` +
    `<p>Your HRV’s averaging ${r1(hrv7)} ms against a 28-day ${r1(hrv28)}, and it’s ${hrvWord}.
     Sleep respiration’s ${r2(resp7)} br/min against ${r2(resp28)}.
     Your sleep score’s ${r1(score7)}, and time awake in bed is ${r1(awake7)} min against ${r1(awake28)}. ${overtraining}</p>` +
    gap +
    cover +
    `<p style="margin-top:9px;font-size:12.5px">Training load <b style="color:var(${band === 'ok' && !thin ? '--good' : '--warning'})">${loadWord}${
      acwr === null ? '' : ' (' + r2(acwr) + '× of the 4-week average)'
    }${thin ? ', short baseline' : ''}</b>
     &nbsp;&middot;&nbsp; Recovery <b style="color:var(${recoveryGood ? '--good' : '--warning'})">${recoveryGood ? 'good' : 'mixed'}</b>
     &nbsp;&middot;&nbsp; Overtraining <b style="color:var(${recoveryGood ? '--good' : '--warning'})">${
       recoveryGood ? 'the data doesn’t support it' : 'worth another look'
     }</b>
     &nbsp;&middot;&nbsp; Race date <b style="color:var(--ink-2)">not set</b></p>`;

  v.innerHTML = dashEmpty(v.innerHTML);
  return v;
}
