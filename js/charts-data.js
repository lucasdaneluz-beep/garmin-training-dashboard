// ============================================================================
// charts-data.js - the eight chart specs, lifted from buildCharts() in the
// original page. This module owns the copy and the numbers only; charts.js owns
// the drawing. Change a chart here without touching the SVG engine.
// ============================================================================

import { createChart } from './charts.js';
import { fmtD, r1, r2, int, mean, vals, inW, shift, el } from './format.js';

export function buildCharts(ctx) {
  const { D, M, S7, S28, END, blocks, vol7, volWeekAvg, acwr, latest, fullStats } = ctx;

  const dayLbl = (s) => fmtD(s).replace(' ', ' ');
  const shortLbl = (s) => s.slice(8) + '/' + s.slice(5, 7);

  const hrvDays = D.hrv.filter((r) => inW(r.date, S28, END));
  const sl = D.sleep.filter((r) => inW(r.date, S28, END));
  const bb = D.bb.filter((r) => inW(r.date, S28, END));
  const iw = D.intensity_weeks.filter((w) => inW(w.week_start, shift(S28, -6), END));
  const missIn = M.missing_days.sleep.filter((d) => inW(d, S28, END)).map(fmtD).join(', ');

  const cards = [];

  cards.push(
    createChart({
      title: 'Weekly running volume vs target',
      sub: 'Each bar is a 7-day block. The shaded band is your ' + M.weekly_target_km[0] + '-' + M.weekly_target_km[1] + ' km target.',
      stats: [
        { k: 'Latest 7 days', v: r1(vol7) + ' km' },
        { k: '7-day avg', v: r1(vol7) + ' km' },
        { k: '28-day avg/week', v: r1(volWeekAvg) + ' km' },
      ],
      statsNote:
        'On a weekly chart the latest block and the 7-day average are the same number, so they match on purpose. The acute to chronic ratio of ' +
        (acwr === null ? 'n/a' : r2(acwr) + '×') +
        ' is worked out here from your run distances, not taken from Garmin.',
      type: 'bar',
      fmt: (x) => r1(x) + '',
      labelBars: true,
      band: M.weekly_target_km,
      bandLabel: 'target',
      refs: [{ y: volWeekAvg, label: '4-wk avg', v: '--ink-2' }],
      series: [
        {
          name: 'Distance (km)',
          v: '--series-1',
          pts: [...blocks].reverse().map((b) => ({
            x: fmtD(b.b),
            full: b.label + ' (' + b.n + ' runs)',
            y: r2(b.km),
            v: b.km >= M.weekly_target_km[0] ? '--series-1' : '--serious',
          })),
        },
      ],
      xHead: '7-day block',
    })
  );

  cards.push(
    createChart({
      title: 'Overnight HRV, nightly vs rolling baseline',
      sub: "Single nights bounce around. It's the baseline you act on.",
      stats: [
        { k: 'Last night', v: (latest.hrv.n ?? '–') + ' ms' },
        { k: '7-day avg', v: r1(mean(vals(D.hrv, 'n', S7, END))) + ' ms' },
        { k: '28-day avg', v: r1(mean(vals(D.hrv, 'n', S28, END))) + ' ms' },
      ],
      statsNote:
        "The orange line is Garmin's own rolling 7-day baseline, now " +
        latest.hrv.w +
        ' ms.' +
        (missIn ? ' ' + missIn + " has no reading, so it's skipped." : ''),
      type: 'line',
      fmt: (x) => r1(x) + ' ms',
      xEvery: 3,
      markers: true,
      refs: [{ y: mean(vals(D.hrv, 'n', S28, END)), label: '28-day', v: '--ink-2' }],
      endLabel: (s, p) => r1(p.y) + ' ms',
      series: [
        { name: 'Last night', v: '--series-1', pts: hrvDays.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.n })) },
        { name: '7-day baseline (Garmin)', v: '--series-2', pts: hrvDays.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.w })) },
      ],
      xHead: 'Night',
    })
  );

  cards.push(
    createChart({
      title: 'Sleep duration',
      sub: 'One bar per night.',
      stats: [
        { k: 'Last night', v: r2(latest.sleep.h) + ' h' },
        { k: '7-day avg', v: r2(mean(vals(D.sleep, 'h', S7, END))) + ' h' },
        { k: '28-day avg', v: r2(mean(vals(D.sleep, 'h', S28, END))) + ' h' },
      ],
      statsNote: missIn
        ? missIn + " has no sleep record, so it's left out of both averages rather than counted as zero."
        : 'Every night in this window has a record.',
      type: 'bar',
      fmt: (x) => r2(x) + 'h',
      xEvery: 3,
      refs: [
        { y: mean(vals(D.sleep, 'h', S7, END)), label: '7-day', v: '--series-2' },
        { y: mean(vals(D.sleep, 'h', S28, END)), label: '28-day', v: '--ink-2' },
        { y: 7, label: '7h', v: '--ink-2' },
      ],
      series: [{ name: 'Hours asleep', v: '--series-1', pts: sl.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.h })) }],
      xHead: 'Night',
    })
  );

  cards.push(
    createChart({
      title: 'Body Battery charged vs drained',
      sub: 'Points you win back overnight against points you spend in the day.',
      stats: [
        { k: 'Latest (part-day)', v: latest.bb.c + ' / ' + latest.bb.d },
        { k: '7-day avg', v: r1(mean(vals(D.bb, 'c', S7, END))) + ' / ' + r1(mean(vals(D.bb, 'd', S7, END))) },
        { k: '28-day avg', v: r1(mean(vals(D.bb, 'c', S28, END))) + ' / ' + r1(mean(vals(D.bb, 'd', S28, END))) },
      ],
      statsNote:
        'Shown as charged / drained. ' +
        M.partial_days.map(fmtD).join(', ') +
        " is only a part-day, so that drain isn't a full day's spend.",
      type: 'line',
      fmt: (x) => Math.round(x) + '',
      xEvery: 3,
      series: [
        { name: 'Charged', v: '--series-3', pts: bb.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.c })) },
        { name: 'Drained', v: '--series-2', pts: bb.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.d })) },
      ],
      xHead: 'Day',
    })
  );

  cards.push(
    createChart({
      title: 'Sleep stages and score',
      sub:
        "Hours in each stage, night by night. Light sleep is whatever is left once deep and REM are taken out, and awake time sits on top of the asleep total. Hover a bar for that night's split.",
      stats: [
        { k: 'Sleep score last night', v: latest.sleep.score },
        { k: '7-day avg', v: r1(mean(vals(D.sleep, 'score', S7, END))) },
        { k: '28-day avg', v: r1(mean(vals(D.sleep, 'score', S28, END))) },
      ],
      type: 'stack',
      fmt: (x) => r2(x) + ' h',
      xEvery: 3,
      series: [
        { name: 'Deep', v: '--series-1', pts: sl.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date) + ', score ' + r.score, y: r2((r.h * r.deep) / 100) })) },
        { name: 'Light', v: '--series-2', pts: sl.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r2((r.h * (100 - r.deep - r.rem)) / 100) })) },
        { name: 'REM', v: '--series-3', pts: sl.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r2((r.h * r.rem) / 100) })) },
        { name: 'Awake', v: '--series-4', pts: sl.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r2(r.awake_s / 3600) })) },
      ],
      xHead: 'Night',
    })
  );

  cards.push(
    createChart({
      title: 'Resting heart rate',
      sub: 'Measured overnight. A sustained rise of 3 bpm or more is the signal, not one night.',
      stats: [
        { k: 'Last night', v: latest.sleep.rhr + ' bpm' },
        { k: '7-day avg', v: r1(mean(vals(D.sleep, 'rhr', S7, END))) + ' bpm' },
        { k: '28-day avg', v: r1(mean(vals(D.sleep, 'rhr', S28, END))) + ' bpm' },
      ],
      type: 'line',
      fmt: (x) => r1(x) + ' bpm',
      xEvery: 3,
      refs: [{ y: mean(vals(D.sleep, 'rhr', S28, END)), label: '28-day', v: '--series-2' }],
      series: [{ name: 'Resting HR', v: '--series-1', pts: sl.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.rhr })) }],
      xHead: 'Night',
    })
  );

  cards.push(
    createChart({
      title: 'Sleep respiration rate',
      sub: "Breaths per minute while you're asleep. Drift upward is an early illness flag.",
      stats: [
        { k: 'Last night', v: (latest.resp.s ?? '–') + ' br/min' },
        { k: '7-day avg', v: r2(mean(vals(D.resp, 's', S7, END))) + ' br/min' },
        { k: '28-day avg', v: r2(mean(vals(D.resp, 's', S28, END))) + ' br/min' },
      ],
      type: 'line',
      fmt: (x) => r1(x) + ' br/min',
      xEvery: 3,
      refs: [{ y: mean(vals(D.resp, 's', S28, END)), label: '28-day', v: '--series-2' }],
      series: [
        {
          name: 'Respiration',
          v: '--series-3',
          pts: D.resp.filter((r) => inW(r.date, S28, END)).map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r.s })),
        },
      ],
      xHead: 'Night',
    })
  );

  const iwLatest = iw.length ? iw[0] : null;
  const iwSorted = [...iw].sort((a, b) => (a.week_start < b.week_start ? -1 : 1));

  cards.push(
    createChart({
      title: 'Intensity minutes per week',
      sub: 'Garmin counts each vigorous minute twice, so the total is moderate + 2×vigorous.',
      stats: [
        { k: 'Latest week', v: iwLatest ? iwLatest.total : '–' },
        { k: '7-day avg', v: iwLatest ? iwLatest.total : '–' },
        { k: '4-week avg', v: r1(mean(iw.map((w) => w.total))) },
      ],
      statsNote: 'The goal is 150 a week. The most recent week is still in progress, so it pulls the 4-week average down.',
      type: 'bar',
      fmt: (x) => Math.round(x) + '',
      labelBars: true,
      refs: [{ y: 150, label: 'goal', v: '--ink-2' }],
      series: [
        {
          name: 'Total intensity minutes',
          v: '--series-1',
          pts: iwSorted.map((w, i) => ({
            x: fmtD(w.week_start),
            full: 'Week of ' + dayLbl(w.week_start) + (i === iwSorted.length - 1 ? ' (partial)' : ''),
            y: w.total,
            v: i === iwSorted.length - 1 ? '--serious' : '--series-1',
          })),
        },
      ],
      xHead: 'Week starting',
    })
  );

  // Daily steps and calories: the stats rows were only ever shown as tiles. They
  // get a chart each so their tabs have something to look at. Part-days are
  // left out, as the tiles do.
  const dailyChart = (title, sub, field, unit, noun) => {
    const rows = fullStats.filter((r) => inW(r.date, S28, END) && r[field] != null);
    if (!rows.length) {
      const card = el('div', 'card');
      card.dataset.k = title;
      card.append(el('h3', null, title), el('p', 'sub', 'No complete days in this window.'));
      return card;
    }
    const a7 = mean(vals(fullStats, field, S7, END));
    const a28 = mean(vals(fullStats, field, S28, END));
    const last = rows[rows.length - 1];
    return createChart({
      title,
      sub,
      stats: [
        { k: 'Latest full day', v: int(last[field]) + unit },
        { k: '7-day avg', v: a7 === null ? '–' : int(a7) + unit },
        { k: '28-day avg', v: a28 === null ? '–' : int(a28) + unit },
      ],
      statsNote: 'Complete days only' + (M.partial_days.length ? '. ' + M.partial_days.map(fmtD).join(', ') + ' is a part-day and is left out.' : '.'),
      type: 'bar',
      fmt: (x) => int(x),
      ytick: (v) => (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : Math.round(v) + ''),
      xEvery: 3,
      refs: [
        ...(a7 === null ? [] : [{ y: a7, label: '7-day', v: '--series-2' }]),
        ...(a28 === null ? [] : [{ y: a28, label: '28-day', v: '--ink-2' }]),
      ],
      series: [{ name: noun, v: '--series-1', pts: rows.map((r) => ({ x: shortLbl(r.date), full: dayLbl(r.date), y: r[field] })) }],
      xHead: 'Day',
    });
  };
  cards.push(dailyChart('Daily steps', 'One bar per complete day.', 'steps', '', 'Steps'));
  cards.push(dailyChart('Daily calories burned', 'Total daily burn, resting included. One bar per complete day.', 'tot', ' kcal', 'Calories'));

  return cards;
}
