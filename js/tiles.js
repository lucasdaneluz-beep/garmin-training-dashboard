// ============================================================================
// tiles.js - the sixteen headline metric cards, lifted from buildTiles() in the
// original page. buildTiles(ctx) returns an array of DOM nodes; app.js mounts
// them. Copy and thresholds are unchanged.
// ============================================================================

import { isDailyTile } from './tabs.js';
import { dashEmpty, el, r1, r2, mean, vals, inW, fmtD, int } from './format.js';
import { gauge } from './gauge.js';

const ICONS = {
  run: '<circle cx="16" cy="5" r="2"/><path d="M13 10.5 9.5 13l2 3.5-2.5 4"/><path d="M13 10.5 16.5 13H20"/><path d="M11.5 16.5 7 15l-3 1.5"/>',
  flag: '<path d="M6 21V4"/><path d="M6 5h10l-2 3 2 3H6"/>',
  pulse: '<path d="M2 12h4l2.5-6 4 12 2.5-6H22"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"/>',
  star: '<path d="M12 3.5 14.6 9l5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.8 9.4 9Z"/>',
  eye: '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  waves: '<path d="M3 9c3-3 5 3 8 0s5 3 8 0"/><path d="M3 15c3-3 5 3 8 0s5 3 8 0"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.3 2A3.5 3.5 0 0 0 7 18Z"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-9.5A4.5 4.5 0 0 1 12 7.8a4.5 4.5 0 0 1 7.5 2.7C19.5 15.4 12 20 12 20Z"/>',
  lungs: '<path d="M12 4v9"/><path d="M12 9c-1.5-2-3-2.5-4.2-1.6C6.2 8.5 5 11 5 14.5c0 2.5.8 4 2.5 4S11 17 11 14.5"/><path d="M12 9c1.5-2 3-2.5 4.2-1.6C17.8 8.5 19 11 19 14.5c0 2.5-.8 4-2.5 4S13 17 13 14.5"/>',
  dial: '<path d="M4.5 18a9 9 0 1 1 15 0"/><path d="M12 14.5 16 10"/>',
  battery: '<rect x="2.5" y="8" width="16" height="8.5" rx="2"/><path d="M21.5 11v3"/>',
  foot: '<path d="M8 20c-1.7 0-2.8-1.1-2.8-2.8 0-2 1.3-2.9 1.3-5.2C6.5 8.5 7.6 5 10.2 5s3 2.6 3 5.2c0 2.6-1.4 3.9-1.4 6.1C11.8 18.7 10 20 8 20Z"/><circle cx="17.5" cy="15" r="2.2"/>',
  flame: '<path d="M12 21c3.9 0 6.5-2.5 6.5-6 0-4.5-5-6.5-4-11-3 1.5-5.5 4.5-5.5 7.5 0 1.3.4 2.2 0 2.8-.7 1-2 .3-2-1.3C5.9 14.6 5.5 15.8 5.5 17c0 2.3 2.6 4 6.5 4Z"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2"/><path d="M9.5 2.5h5"/>',
};

const ico = (k) => (ICONS[k] ? `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>` : '');

const ST = {
  good: { c: '--good', ic: '●', t: 'On track' },
  warn: { c: '--warning', ic: '▲', t: 'Watch' },
  ser: { c: '--serious', ic: '▲', t: 'Action' },
  crit: { c: '--critical', ic: '■', t: 'Priority' },
  neu: { c: '--ink-2', ic: '○', t: 'Context' },
};

function chip(k, label) {
  const s = ST[k];
  return `<span class="chip" style="color:var(${s.c})"><span class="ic">${s.ic}</span>${label || s.t}</span>`;
}

function tile(o) {
  // Daily tabs: no 7-day delta or 7-day marker, only the latest day against the 28-day range.
  if (isDailyTile(o.label)) o = { ...o, nobase: true, v7: null, gauge: o.gauge && { ...o.gauge, v7: null } };
  const t = el('div', 'tile');
  t.dataset.k = o.label;
  let delta = '';
  if (!o.na && !o.nobase && !o.baseText && o.v7 != null && o.v28 != null && o.v28 !== 0) {
    const d = ((o.v7 - o.v28) / Math.abs(o.v28)) * 100;
    delta = `<span style="color:var(${o.dpos ? '--up-good' : '--ink-2'})">${d >= 0 ? '+' : ''}${r1(d)}%</span>`;
  }
  const gaugeHasValue = o.gauge && o.gauge.latest != null && isFinite(o.gauge.latest);

  t.innerHTML =
    `<div class="tl">${ico(o.icon)}<span>${o.label}</span></div>` +
    (o.na
      ? `<div class="na">${o.na}</div>`
      : gaugeHasValue
        ? ''
        : `<div class="gval">${o.f(o.big !== undefined ? o.big : o.v7)}${o.unit || ''}</div>`) +
    (o.gauge ? gauge(Object.assign({ aria: o.label, delta }, o.gauge)) : '') +
    (o.baseText ? `<div class="base">${o.baseText}</div>` : '') +
    (o.why ? `<div class="why">${o.why}</div>` : '') +
    (o.action ? `<div class="action">${o.action}</div>` : '') +
    (o.note ? `<div class="base">${o.note}</div>` : '') +
    (o.st ? chip(o.st, o.stLabel) : '');

  t.innerHTML = dashEmpty(t.innerHTML);
  return t;
}

export function buildTiles(ctx) {
  const { D, M, S7, S28, END, RANGE28, runs, fullStats, latest, acwr, blocks, vol7, volWeekAvg, longest } = ctx;

  const out = [];

  const hrvS = vals(D.hrv, 'n', S28, END);
  const hrv7 = mean(vals(D.hrv, 'n', S7, END));
  const hrv28 = mean(hrvS);
  const hS = vals(D.sleep, 'h', S28, END);
  const scS = vals(D.sleep, 'score', S28, END);
  const awS = D.sleep.filter((r) => inW(r.date, S28, END)).map((r) => r.awake_s / 60);
  const dpS = vals(D.sleep, 'deep', S28, END);
  const remS = vals(D.sleep, 'rem', S28, END);
  const rhrS = vals(D.sleep, 'rhr', S28, END);
  const rspS = vals(D.resp, 's', S28, END);
  const stS = vals(D.sleep, 'stress', S28, END);
  const bbS = vals(D.bb, 'c', S28, END);

  const winFull = fullStats.filter((r) => inW(r.date, S28, END));
  const stepS = winFull.map((r) => r.steps);
  const calS = winFull.map((r) => r.tot);
  const lastFull = [...winFull].pop() || {};

  const runKm = runs.filter((x) => inW(x.date, S28, END)).map((x) => x.km);
  const rhr28 = mean(rhrS);

  const volStatus = acwr === null ? 'neu' : acwr < 0.7 ? 'crit' : acwr < 0.85 ? 'ser' : acwr <= 1.3 ? 'good' : 'warn';
  const hrvDrop = latest.hrv.n != null && hrv7 !== null ? hrv7 - latest.hrv.n : null;
  const n10 = runs.filter((x) => inW(x.date, S28, END) && x.km >= 10).length;
  const n12 = runs.filter((x) => inW(x.date, S28, END) && x.km >= 12).length;

  out.push(
    tile({
      label: 'Running volume',
      icon: 'run',
      unit: ' km',
      why: "How far you've run in the last 7 days.",
      v7: vol7,
      v28: volWeekAvg,
      f: r1,
      big: vol7,
      gauge: {
        series: blocks.map((b) => b.km),
        latest: vol7,
        latestLabel: 'This week',
        v7: vol7,
        v28: volWeekAvg,
        target: M.weekly_target_km,
        targetLabel: 'Target ' + M.weekly_target_km[0] + '-' + M.weekly_target_km[1] + ' km',
        fmt: (v) => r1(v) + ' km',
      },
      action: "Add about 1.5 km a week until you're inside the band, rather than jumping straight to 25.",
      note: `${blocks[0].n} runs &middot; 28-day figure is the average week`,
      st: volStatus,
      stLabel:
        acwr === null
          ? 'No data'
          : acwr < 0.85
            ? 'Volume falling, ' + r2(acwr) + '× of 4-wk avg'
            : acwr > 1.3
              ? 'Volume spiking, ' + r2(acwr) + '× of 4-wk avg'
              : 'Steady, ' + r2(acwr) + '× of 4-wk avg',
    })
  );

  out.push(
    tile({
      label: 'Longest run',
      icon: 'flag',
      unit: ' km',
      rng: RANGE28,
      why: 'Your longest single run in this window.',
      v7: longest,
      v28: longest,
      f: r1,
      big: longest,
      gauge: { series: runKm, latest: longest, latestLabel: 'Longest', usualLabel: 'Your usual run distance', fmt: (v) => r1(v) + ' km' },
      action: 'Push the long run out 1 to 2 km each week until it passes 16 km.',
      baseText: `28-day maximum &middot; ${longest !== null ? r1((longest / 21.097) * 100) : '–'}% of half-marathon distance`,
      note: `${n10} runs of 10 km or more, ${n12} of 12 km or more. Longest by time was ${r1(
        Math.max(...runs.filter((x) => inW(x.date, S28, END)).map((x) => x.dur_s)) / 60
      )} min`,
      st: longest >= 16 ? 'good' : longest >= 12 ? 'warn' : 'ser',
      stLabel: longest < 12 ? 'Long run far short of race need' : 'Building',
    })
  );

  out.push(
    tile({
      label: 'Overnight HRV',
      icon: 'pulse',
      unit: ' ms',
      why: 'The gap between heartbeats while you sleep, a read on nervous-system recovery.',
      v7: hrv7,
      v28: hrv28,
      f: r1,
      big: latest.hrv.n ?? null,
      dpos: true,
      gauge: { series: hrvS, latest: latest.hrv.n, latestLabel: 'Last night', v7: hrv7, v28: hrv28, fmt: (v) => r1(v) + ' ms' },
      action: 'Protect sleep on hard days, since sleep stress moves this more than mileage does.',
      note:
        END === M.window_end ? `Garmin HRV Status is <b>${M.hrv_status_latest}</b>` : '',
      st: hrvDrop !== null && hrvDrop > 10 ? 'warn' : 'good',
      stLabel: hrvDrop !== null && hrvDrop > 10 ? 'One night >10 ms below baseline' : hrv7 > hrv28 ? 'Baseline rising' : 'Baseline steady',
    })
  );

  out.push(
    tile({
      label: 'Sleep duration',
      icon: 'moon',
      unit: ' h',
      why: "Hours you're actually asleep.",
      v7: mean(vals(D.sleep, 'h', S7, END)),
      v28: mean(hS),
      f: r2,
      dpos: true,
      gauge: {
        series: hS,
        latest: latest.sleep.h,
        latestLabel: 'Last night',
        v7: mean(vals(D.sleep, 'h', S7, END)),
        v28: mean(hS),
        fmt: (v) => r2(v) + ' h',
      },
      action: "You're already there, so hold the same bedtime on training nights.",
      st: mean(vals(D.sleep, 'h', S7, END)) >= 7.5 ? 'good' : 'warn',
    })
  );

  out.push(
    tile({
      label: 'Sleep score',
      icon: 'star',
      why: "Garmin's 0-100 blend of length, stages and disturbance.",
      v7: mean(vals(D.sleep, 'score', S7, END)),
      v28: mean(scS),
      f: r1,
      dpos: true,
      gauge: {
        series: scS,
        latest: latest.sleep.score,
        latestLabel: 'Last night',
        v7: mean(vals(D.sleep, 'score', S7, END)),
        v28: mean(scS),
        fmt: (v) => int(v),
      },
      action: 'Wake-ups are what drag this down, so work on the nights you wake more than once.',
      st: mean(vals(D.sleep, 'score', S7, END)) >= 80 ? 'good' : 'warn',
    })
  );

  out.push(
    tile({
      label: 'Time awake in bed',
      icon: 'eye',
      unit: ' min',
      why: 'Minutes awake after falling asleep.',
      v7: mean(D.sleep.filter((r) => inW(r.date, S7, END)).map((r) => r.awake_s / 60)),
      v28: mean(awS),
      f: r1,
      gauge: {
        series: awS,
        latest: latest.sleep.awake_s / 60,
        latestLabel: 'Last night',
        v7: mean(D.sleep.filter((r) => inW(r.date, S7, END)).map((r) => r.awake_s / 60)),
        v28: mean(awS),
        fmt: (v) => r1(v) + ' min',
      },
      action: "Keep a steady wake time, and get up if you're still awake after 20 minutes.",
      st: 'good',
      stLabel: 'Fragmentation low',
    })
  );

  out.push(
    tile({
      label: 'Deep sleep',
      icon: 'waves',
      unit: ' %',
      why: 'Share of the night in deep sleep, the physically restorative stage.',
      v7: mean(vals(D.sleep, 'deep', S7, END)),
      v28: mean(dpS),
      f: r1,
      dpos: true,
      gauge: { series: dpS, latest: latest.sleep.deep, latestLabel: 'Last night', v7: mean(vals(D.sleep, 'deep', S7, END)), v28: mean(dpS), fmt: (v) => r1(v) + '%' },
      action: 'Deep sleep sits early in the night, so go to bed earlier rather than sleeping in.',
      st: 'good',
    })
  );

  out.push(
    tile({
      label: 'REM sleep',
      icon: 'cloud',
      unit: ' %',
      why: 'Share of the night in REM, the mental-recovery stage.',
      v7: mean(vals(D.sleep, 'rem', S7, END)),
      v28: mean(remS),
      f: r1,
      dpos: true,
      gauge: { series: remS, latest: latest.sleep.rem, latestLabel: 'Last night', v7: mean(vals(D.sleep, 'rem', S7, END)), v28: mean(remS), fmt: (v) => r1(v) + '%' },
      action: 'REM sits late in the night, so protect the last 90 minutes rather than cutting them short.',
      st: 'good',
    })
  );

  out.push(
    tile({
      label: 'Resting HR',
      icon: 'heart',
      unit: ' bpm',
      why: 'Your lowest heart rate overnight.',
      v7: mean(vals(D.sleep, 'rhr', S7, END)),
      v28: rhr28,
      f: r1,
      gauge: { series: rhrS, latest: latest.sleep.rhr, latestLabel: 'Last night', v7: mean(vals(D.sleep, 'rhr', S7, END)), v28: rhr28, fmt: (v) => r1(v) + ' bpm' },
      action: 'Judge it over three mornings after a hard session rather than reacting to one.',
      st: latest.sleep.rhr - rhr28 >= 3 ? 'warn' : 'good',
      stLabel: latest.sleep.rhr - rhr28 >= 3 ? 'Last night elevated' : 'Stable',
    })
  );

  out.push(
    tile({
      label: 'Sleep respiration',
      icon: 'lungs',
      unit: ' br/min',
      why: "Breaths per minute while you're asleep.",
      v7: mean(vals(D.resp, 's', S7, END)),
      v28: mean(rspS),
      f: r2,
      gauge: { series: rspS, latest: latest.resp.s, latestLabel: 'Last night', v7: mean(vals(D.resp, 's', S7, END)), v28: mean(rspS), fmt: (v) => r2(v) + ' br/min' },
      action: 'Nothing to change, just flag it if it climbs by a breath or more for several nights.',
      st: 'good',
      stLabel: 'No drift',
    })
  );

  out.push(
    tile({
      label: 'Sleep stress',
      icon: 'dial',
      why: "Garmin's overnight stress reading, and the best predictor of your HRV.",
      v7: mean(vals(D.sleep, 'stress', S7, END)),
      v28: mean(stS),
      f: r1,
      gauge: { series: stS, latest: latest.sleep.stress, latestLabel: 'Last night', v7: mean(vals(D.sleep, 'stress', S7, END)), v28: mean(stS), fmt: (v) => r1(v) },
      action: 'Treat a high reading as a cue to take the next day easy.',
      note: `Correlation with your HRV is r = −0.86`,
      st: latest.sleep.stress >= 22 ? 'warn' : 'good',
      stLabel: latest.sleep.stress >= 22 ? 'Last night elevated' : 'Low',
    })
  );

  out.push(
    tile({
      label: 'Body Battery charged',
      icon: 'battery',
      why: 'Energy points you win back overnight, out of 100.',
      v7: mean(vals(D.bb, 'c', S7, END)),
      v28: mean(bbS),
      f: r1,
      dpos: true,
      gauge: { series: bbS, latest: latest.bb.c, latestLabel: 'Last night', v7: mean(vals(D.bb, 'c', S7, END)), v28: mean(bbS), fmt: (v) => int(v) },
      action: 'Charge comes from sleep, so an earlier night lifts this more than a rest day does.',
      note: `Drained ${latest.bb.d ?? '–'} that day &middot; 28-day average ${r1(mean(vals(D.bb, 'd', S28, END)))}`,
      st: 'good',
    })
  );

  out.push(
    tile({
      label: 'Steps',
      icon: 'foot',
      why: 'Daily steps on complete days.',
      v7: mean(vals(fullStats, 'steps', S7, END)),
      v28: mean(stepS),
      f: (x) => (x === null ? '–' : int(x)),
      dpos: true,
      gauge: {
        series: stepS,
        latest: lastFull.steps,
        latestLabel: lastFull.date ? fmtD(lastFull.date) : 'Latest',
        v7: mean(vals(fullStats, 'steps', S7, END)),
        v28: mean(stepS),
        fmt: (v) => int(v),
      },
      action: 'This follows your running, so it climbs on its own as you rebuild mileage.',
      note: 'Complete days only. ' + M.partial_days.map(fmtD).join(', ') + ' left out as a part-day',
      st: 'neu',
      stLabel: 'Moves with training',
    })
  );

  out.push(
    tile({
      label: 'Calories burned',
      icon: 'flame',
      unit: ' kcal',
      why: 'Total daily burn, resting included.',
      v7: mean(vals(fullStats, 'tot', S7, END)),
      v28: mean(calS),
      f: (x) => (x === null ? '–' : int(x)),
      gauge: {
        series: calS,
        latest: lastFull.tot,
        latestLabel: lastFull.date ? fmtD(lastFull.date) : 'Latest',
        v7: mean(vals(fullStats, 'tot', S7, END)),
        v28: mean(calS),
        fmt: (v) => int(v) + ' kcal',
      },
      action: 'Tracks training volume, so rebuild mileage rather than chasing the number.',
      note: `Active portion ${lastFull.act != null ? int(lastFull.act) : '–'} kcal on the latest full day, 28-day average ${int(mean(vals(fullStats, 'act', S28, END)))} kcal`,
      st: 'neu',
      stLabel: 'Tracks training',
    })
  );

  out.push(
    tile({
      label: 'VO₂ max (running)',
      icon: 'trend',
      unit: ' ml/kg/min',
      rng: fmtD(M.vo2max.first_date) + ' - ' + fmtD(M.window_end),
      why: 'An estimate of your aerobic engine.',
      v7: M.vo2max.latest,
      v28: M.vo2max.first,
      f: r1,
      big: M.vo2max.latest,
      gauge: {
        series: [M.vo2max.first, M.vo2max.latest],
        latest: M.vo2max.latest,
        latestLabel: 'Now',
        usual: false,
        fmt: (v) => r1(v) + ' ml/kg/min',
      },
      action: 'It stalled when volume dropped, so steady weekly mileage will move it before intensity does.',
      baseText: `${r1(M.vo2max.first)} on ${fmtD(M.vo2max.first_date)} &rarr; ${r1(M.vo2max.latest)} now &middot; <span style="color:var(--up-good)">+${r1(
        M.vo2max.latest - M.vo2max.first
      )}</span>`,
      note: `Unchanged since ${fmtD(M.vo2max.last_change_date)}, 12 days flat`,
      st: 'warn',
      stLabel: 'Gains have stalled',
    })
  );

  out.push(
    tile({
      label: 'Predicted half marathon',
      icon: 'timer',
      rng: 'as of ' + fmtD(M.pulled),
      why: "Garmin's guess from VO₂ max alone. It can't see that you've never run past 10.2 km.",
      v7: 0,
      v28: 0,
      f: () => M.race_predictions.half_marathon,
      big: 0,
      gauge: { series: [], latest: null },
      action: 'Get a 16 km long run into the log before you lean on this number.',
      baseText: 'Garmin race predictor, updated ' + fmtD(M.pulled),
      note: `10K ${M.race_predictions['10K']} &middot; 5K ${M.race_predictions['5K']}`,
      st: 'neu',
      stLabel: 'Treat as optimistic',
    })
  );

  return out;
}
