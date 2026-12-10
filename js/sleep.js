import { el, fmtD, int } from './format.js';

// Fitbit's order, top to bottom: awake, REM, light, deep.
const STAGES = {
  awake: { label: 'Awake', color: '--sleep-awake' },
  rem: { label: 'REM', color: '--sleep-rem' },
  light: { label: 'Light', color: '--sleep-light' },
  deep: { label: 'Deep', color: '--sleep-deep' },
};
const ORDER = ['awake', 'rem', 'light', 'deep'];

function durationLabel(minutes) {
  if (minutes == null || !isFinite(minutes)) return '—';
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return hours ? `${hours} hr ${remainder} min` : `${remainder} min`;
}

const fin = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));

// A stage the record does not contain is null, never 0, so it can be left out.
// Light sleep is not stored: it is total sleep minus deep minus REM, so it is only
// known when both of those are.
function stageMinutes(sleep) {
  const sleepMinutes = Math.max(0, Math.round(Number(sleep.h) * 60));
  const awake = fin(sleep.awake_s) ? Math.max(0, Math.round(Number(sleep.awake_s) / 60)) : null;
  const deep = fin(sleep.deep) ? Math.max(0, sleepMinutes * (Number(sleep.deep) / 100)) : null;
  const rem = fin(sleep.rem) ? Math.max(0, sleepMinutes * (Number(sleep.rem) / 100)) : null;
  const light = deep !== null && rem !== null ? Math.max(0, sleepMinutes - deep - rem) : null;
  return { awake, rem, light, deep, sleep: sleepMinutes, inBed: sleepMinutes + (awake ?? 0) };
}

const LEVEL = ['deep', 'light', 'rem', 'awake']; // Garmin activityLevel 0..3

// The real timeline Garmin recorded for the night, when the refresh fetched it:
// {start, end (UTC ISO), segs: [[offset_s, dur_s, level]]}. Returns null when it is missing or unusable.
function realNight(sleep) {
  const st = sleep && sleep.stages;
  if (!st || !Array.isArray(st.segs) || !st.segs.length) return null;
  const t0 = Date.parse(st.start), t1 = Date.parse(st.end);
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return null;
  const segments = [];
  const m = { awake: 0, rem: 0, light: 0, deep: 0 };
  for (const g of st.segs) {
    const [off, dur, lv] = Array.isArray(g) ? g.map(Number) : [];
    const stage = LEVEL[lv];
    if (!stage || !Number.isFinite(off) || !(dur > 0)) continue;
    segments.push({ stage, minutes: dur / 60, at: t0 + off * 1000 });
    m[stage] += dur / 60;
  }
  if (!segments.length) return null;
  const sleepMin = m.rem + m.light + m.deep;
  return { segments, t0, t1, m: { ...m, sleep: sleepMin, inBed: sleepMin + m.awake } };
}
const clock = (ms) => new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

const missingStages = (m) => ORDER.filter((k) => m[k] === null);
// Stages that get a band: present in the data and longer than zero.
const drawnStages = (m) => ORDER.filter((k) => m[k] !== null && m[k] > 0);

// The record holds stage totals, not the original transitions, so the order of
// the stages across the night is an estimate built from typical sleep cycles.
// No stage amount is added or changed here: only how the totals are arranged.
function buildSegments(m) {
  const sleepMin = m.sleep;
  const cycles = Math.min(6, Math.max(3, Math.round(sleepMin / 90)));
  const deepWeights = [0.38, 0.28, 0.18, 0.1, 0.04, 0.02].slice(0, cycles);
  const remWeights = [0.06, 0.12, 0.2, 0.24, 0.2, 0.18].slice(0, cycles);
  const deepTotal = deepWeights.reduce((a, v) => a + v, 0);
  const remTotal = remWeights.reduce((a, v) => a + v, 0);
  const segments = [];

  for (let i = 0; i < cycles; i += 1) {
    const lightChunk = (m.light ?? 0) / cycles;
    const deepChunk = (m.deep ?? 0) * (deepWeights[i] / deepTotal);
    const remChunk = (m.rem ?? 0) * (remWeights[i] / remTotal);
    const awakeChunk = (m.awake ?? 0) / cycles;

    if (lightChunk * 0.55 > 0) segments.push({ stage: 'light', minutes: lightChunk * 0.55 });
    if (deepChunk > 0) segments.push({ stage: 'deep', minutes: deepChunk });
    if (lightChunk * 0.45 > 0) segments.push({ stage: 'light', minutes: lightChunk * 0.45 });
    if (remChunk > 0) segments.push({ stage: 'rem', minutes: remChunk });
    if (awakeChunk > 0) segments.push({ stage: 'awake', minutes: awakeChunk });
  }
  return segments;
}

// Fitbit-style ribbon: one rounded bar per stretch in a stage, joined by short
// vertical links that fade from the colour of one stage to the next. Only the
// stages that are in the data get a row. There are no clock times in the record,
// so the two axis labels are hours elapsed. Two layouts of the same drawing: a
// wide one, and a compact one for phones so the labels stay readable.
function timelineSvg(m, dateLabel, compact = false, real = null) {
  const rowsKeys = drawnStages(m);
  const segments = (real ? real.segments : buildSegments(m)).filter((sg) => rowsKeys.includes(sg.stage));
  const total = segments.reduce((a, sg) => a + sg.minutes, 0);
  if (!rowsKeys.length || total <= 0) return '';

  const id = compact ? 'c' : 'w';
  const vbW = compact ? 340 : 820;
  const x0 = compact ? 10 : 20;
  const width = vbW - 2 * x0;
  const H = compact ? 15 : 20;
  const top = 22, bottom = 168, axisY = 196, labelY = 218;
  const vbH = 232;
  const rowY = {};
  rowsKeys.forEach((k, i) => (rowY[k] = rowsKeys.length === 1 ? (top + bottom) / 2 : top + (i * (bottom - top)) / (rowsKeys.length - 1)));

  let cursor = 0, prev = null, links = '', bars = '', defs = '';
  segments.forEach((sg, i) => {
    const y = rowY[sg.stage];
    const sx = x0 + (cursor / total) * width;
    const ex = x0 + ((cursor + sg.minutes) / total) * width;
    const w = Math.max(compact ? 5 : 7, ex - sx);
    if (prev) {
      const gx = sx - (compact ? 1.5 : 2.5);
      defs += `<linearGradient id="${id}g${i}" gradientUnits="userSpaceOnUse" x1="0" y1="${prev.y}" x2="0" y2="${y}"><stop offset="0" style="stop-color:var(${STAGES[prev.stage].color})"/><stop offset="1" style="stop-color:var(${STAGES[sg.stage].color})"/></linearGradient>`;
      links += `<rect x="${gx.toFixed(2)}" y="${Math.min(prev.y, y)}" width="${compact ? 3 : 5}" height="${Math.abs(y - prev.y)}" fill="url(#${id}g${i})"/>`;
    }
    bars += `<rect x="${sx.toFixed(2)}" y="${y - H / 2}" width="${w.toFixed(2)}" height="${H}" rx="${H / 2.6}" fill="var(${STAGES[sg.stage].color})"/>`;
    cursor += sg.minutes;
    prev = { y, stage: sg.stage };
  });

  const totalLabel = durationLabel(total);
  const aria = `${real ? 'Sleep stages' : 'Estimated sleep stages'} for ${dateLabel}: ${rowsKeys.map((k) => `${STAGES[k].label} ${durationLabel(m[k])}`).join(', ')}.`;
  return `<svg class="sleep-timeline ${compact ? 'compact' : 'wide'}" viewBox="0 0 ${vbW} ${vbH}" ${compact ? 'aria-hidden="true"' : `role="img" aria-label="${aria}"`}>
    <title>Sleep stages for ${dateLabel}</title>
    <defs>${defs}</defs>
    ${links}${bars}
    <line class="sleep-axis" x1="${x0}" y1="${axisY}" x2="${x0 + width}" y2="${axisY}" />
    <text class="sleep-axis-label" x="${x0}" y="${labelY}">${real ? clock(real.t0) : '0 hr'}</text>
    <text class="sleep-axis-label" x="${x0 + width}" y="${labelY}" text-anchor="end">${real ? clock(real.t1) : totalLabel}</text>
  </svg>`;
}

function stageRows(m) {
  return ORDER.filter((k) => m[k] !== null)
    .map((key) => {
      const stage = STAGES[key];
      const value = m[key];
      const percent = m.inBed ? Math.round((value / m.inBed) * 100) : 0;
      return `<div class="sleep-stage-row">
        <div class="sleep-stage-bar" style="--stage-color:var(${stage.color});--stage-width:${Math.max(percent, value > 0 ? 3 : 0)}%"><span>${percent}%</span></div>
        <div class="sleep-stage-name"><span>${stage.label}</span><strong>${durationLabel(value)}</strong></div>
      </div>`;
    })
    .join('');
}

export function buildSleepView(ctx) {
  const view = el('section', 'sleep-view');
  view.id = 'sleepView';
  const day = ctx.DAY || ctx.END;
  const sleep = ctx.D.sleep.find((r) => r.date === day) || {};
  const isLast = day === ctx.M.window_end;

  if (sleep.h == null) {
    view.innerHTML = `<div class="sleep-empty"><span class="section-kicker">Sleep overview</span><h2>No sleep record for ${fmtD(day)}</h2><p>Pick another day with the arrows above.</p></div>`;
    return view;
  }

  const real = realNight(sleep);
  const minutes = real ? real.m : stageMinutes(sleep);
  const dateLabel = fmtD(day);
  const score = sleep.score == null ? null : Math.round(sleep.score);
  const scoreStyle = score == null ? 0 : Math.min(100, Math.max(0, score));
  const scoreLabel = score == null ? '—' : int(score);

  const wide = timelineSvg(minutes, dateLabel, false, real);
  const chartHtml = wide ? wide + timelineSvg(minutes, dateLabel, true, real) : '<p class="sleep-omitted">There is not enough stage data in this record to draw the chart.</p>';
  const gone = missingStages(minutes);
  const chartNote =
    (gone.length
      ? `<p class="sleep-omitted">Not in the imported data, so left out: ${gone.map((k) => STAGES[k].label).join(', ')}.${minutes.light === null ? ' Light sleep is worked out from total sleep minus deep and REM, so it needs both.' : ''}</p>`
      : '') +
    (real
      ? `<p class="sleep-disclaimer">Stages and times are as recorded by your Garmin, shown in this device's time zone.</p>`
      : `<p class="sleep-disclaimer">This night has stage totals only (the refresh keeps the full timeline for the latest seven nights). The amounts are your Garmin figures; the order of the stages is an estimate from typical sleep cycles, and the axis shows hours elapsed.</p>`);

  view.innerHTML = `<div class="sleep-heading">
      <div><span class="section-kicker">Sleep overview</span><h2>${isLast ? 'Last night, at a glance' : 'Night to ' + dateLabel}</h2><p class="section-sub">${dateLabel} · ${durationLabel(minutes.inBed)} in bed</p></div>
      <span class="sleep-source">${real ? 'Stage timeline from Garmin' : 'Estimated stage timeline'}</span>
    </div>
    <div class="sleep-summary-grid">
      <article class="sleep-stat sleep-stat-primary"><span class="sleep-stat-label">Total sleep</span><strong>${durationLabel(minutes.sleep)}</strong><span class="sleep-stat-note">Time actually asleep</span></article>
      <article class="sleep-stat sleep-score-card"><div class="sleep-score" style="--score:${scoreStyle}" aria-label="Sleep score ${scoreLabel} out of 100"><strong>${scoreLabel}</strong><span>/ 100</span></div><div><span class="sleep-stat-label">Sleep score</span><span class="sleep-stat-note">Length, stages and disturbance</span></div></article>
      <article class="sleep-stat"><span class="sleep-stat-label">Time in bed</span><strong>${durationLabel(minutes.inBed)}</strong><span class="sleep-stat-note">${minutes.awake === null ? 'Awake time not recorded' : durationLabel(minutes.awake) + ' awake'}</span></article>
    </div>
    <article class="sleep-card sleep-chart-card">
      <div class="sleep-card-heading"><div><h3>Sleep stages</h3><p>How the night moved between awake, REM, light and deep sleep.</p></div><div class="sleep-legend" aria-label="Sleep stage legend">${drawnStages(minutes).map((key) => `<span><i style="background:var(${STAGES[key].color})"></i>${STAGES[key].label}</span>`).join('')}</div></div>
      ${chartHtml}
      ${chartNote}
    </article>
    <article class="sleep-card sleep-breakdown-card"><div class="sleep-card-heading"><div><h3>Time spent in each stage</h3><p>Stage percentages are shown against total time in bed.</p></div></div>${stageRows(minutes)}</article>`;

  return view;
}
