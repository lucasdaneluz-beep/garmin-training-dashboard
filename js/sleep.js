import { el, fmtD, int } from './format.js';

const STAGES = {
  awake: { label: 'Awake', color: '--sleep-awake', y: 44 },
  rem: { label: 'REM', color: '--sleep-rem', y: 88 },
  light: { label: 'Light', color: '--sleep-light', y: 132 },
  deep: { label: 'Deep', color: '--sleep-deep', y: 176 },
};

function durationLabel(minutes) {
  if (minutes == null || !isFinite(minutes)) return '—';
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const remainder = rounded % 60;
  return hours ? `${hours} hr ${remainder} min` : `${remainder} min`;
}

function stageMinutes(sleep) {
  const sleepMinutes = Math.max(0, Math.round((sleep.h || 0) * 60));
  const awakeMinutes = Math.max(0, Math.round((sleep.awake_s || 0) / 60));
  const deepMinutes = Math.max(0, sleepMinutes * ((sleep.deep || 0) / 100));
  const remMinutes = Math.max(0, sleepMinutes * ((sleep.rem || 0) / 100));
  const lightMinutes = Math.max(0, sleepMinutes - deepMinutes - remMinutes);
  const inBedMinutes = sleepMinutes + awakeMinutes;

  return {
    awake: awakeMinutes,
    rem: remMinutes,
    light: lightMinutes,
    deep: deepMinutes,
    sleep: sleepMinutes,
    inBed: inBedMinutes,
  };
}

function buildSegments(minutes) {
  const cycles = Math.min(6, Math.max(3, Math.round(minutes.sleep / 90)));
  const deepWeights = [0.38, 0.28, 0.18, 0.1, 0.04, 0.02].slice(0, cycles);
  const remWeights = [0.06, 0.12, 0.2, 0.24, 0.2, 0.18].slice(0, cycles);
  const deepTotal = deepWeights.reduce((sum, value) => sum + value, 0);
  const remTotal = remWeights.reduce((sum, value) => sum + value, 0);
  const segments = [];

  for (let i = 0; i < cycles; i += 1) {
    const lightChunk = minutes.light / cycles;
    const deepChunk = minutes.deep * (deepWeights[i] / deepTotal);
    const remChunk = minutes.rem * (remWeights[i] / remTotal);
    const awakeChunk = minutes.awake / cycles;

    if (lightChunk * 0.55 > 0) segments.push({ stage: 'light', minutes: lightChunk * 0.55 });
    if (deepChunk > 0) segments.push({ stage: 'deep', minutes: deepChunk });
    if (lightChunk * 0.45 > 0) segments.push({ stage: 'light', minutes: lightChunk * 0.45 });
    if (remChunk > 0) segments.push({ stage: 'rem', minutes: remChunk });
    if (awakeChunk > 0) segments.push({ stage: 'awake', minutes: awakeChunk });
  }

  return segments;
}

// Two layouts of the same chart: the wide one for tablets and desktops, and a
// compact one for phones (narrower label column and plot, same row heights) so
// the labels stay at a readable size without the chart having to scroll.
function timelineSvg(minutes, dateLabel, compact = false) {
  const x0 = compact ? 58 : 120;
  const width = compact ? 270 : 676;
  const vbWidth = compact ? 340 : 820;
  const total = Math.max(minutes.inBed, 1);
  const segments = buildSegments(minutes);
  let cursor = 0;
  let previousY = null;
  let paths = '';

  for (const segment of segments) {
    const stage = STAGES[segment.stage];
    const start = x0 + (cursor / total) * width;
    const end = x0 + ((cursor + segment.minutes) / total) * width;

    if (previousY !== null) {
      paths += `<line class="sleep-connector" x1="${start.toFixed(2)}" y1="${previousY}" x2="${start.toFixed(2)}" y2="${stage.y}" />`;
    }
    paths += `<line class="sleep-segment" stroke="var(${stage.color})" x1="${start.toFixed(2)}" y1="${stage.y}" x2="${Math.max(start + 2, end).toFixed(2)}" y2="${stage.y}" />`;
    cursor += segment.minutes;
    previousY = stage.y;
  }

  const midpoint = durationLabel(minutes.inBed / 2);
  const totalLabel = durationLabel(minutes.inBed);
  const rows = Object.entries(STAGES)
    .map(([key, stage]) => `<text class="sleep-row-label" x="0" y="${stage.y + 5}">${stage.label}</text>`)
    .join('');
  const grid = [44, 88, 132, 176]
    .map((y) => `<line class="sleep-row-line" x1="${x0}" y1="${y}" x2="${x0 + width}" y2="${y}" />`)
    .join('');

  return `<svg class="sleep-timeline ${compact ? 'compact' : 'wide'}" viewBox="0 0 ${vbWidth} 238" ${compact ? 'aria-hidden="true"' : `role="img" aria-label="Estimated sleep stages for ${dateLabel}. Total sleep ${durationLabel(minutes.sleep)} and time in bed ${totalLabel}."`}>
    <title>Sleep stages for ${dateLabel}</title>
    ${grid}
    ${rows}
    ${paths}
    <line class="sleep-axis" x1="${x0}" y1="212" x2="${x0 + width}" y2="212" />
    <text class="sleep-axis-label" x="${x0}" y="232">0 hr</text>
    <text class="sleep-axis-label" x="${x0 + width / 2}" y="232" text-anchor="middle">${midpoint}</text>
    <text class="sleep-axis-label" x="${x0 + width}" y="232" text-anchor="end">${totalLabel}</text>
  </svg>`;
}

function stageRows(minutes) {
  return ['awake', 'rem', 'light', 'deep']
    .map((key) => {
      const stage = STAGES[key];
      const value = minutes[key];
      const percent = minutes.inBed ? Math.round((value / minutes.inBed) * 100) : 0;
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
  const sleep = ctx.latest.sleep;

  if (sleep.h == null) {
    view.innerHTML = `<div class="sleep-empty"><span class="section-kicker">Sleep overview</span><h2>No sleep record for ${fmtD(ctx.END)}</h2><p>Choose another week or import a pull with sleep data to see the stage timeline.</p></div>`;
    return view;
  }

  const minutes = stageMinutes(sleep);
  const dateLabel = fmtD(ctx.END);
  const score = sleep.score == null ? null : Math.round(sleep.score);
  const scoreStyle = score == null ? 0 : Math.min(100, Math.max(0, score));
  const scoreLabel = score == null ? '—' : int(score);

  view.innerHTML = `<div class="sleep-heading">
      <div><span class="section-kicker">Sleep overview</span><h2>Last night, at a glance</h2><p class="section-sub">${dateLabel} · ${durationLabel(minutes.inBed)} in bed</p></div>
      <span class="sleep-source">Estimated stage timeline</span>
    </div>
    <div class="sleep-summary-grid">
      <article class="sleep-stat sleep-stat-primary"><span class="sleep-stat-label">Total sleep</span><strong>${durationLabel(minutes.sleep)}</strong><span class="sleep-stat-note">Time actually asleep</span></article>
      <article class="sleep-stat sleep-score-card"><div class="sleep-score" style="--score:${scoreStyle}" aria-label="Sleep score ${scoreLabel} out of 100"><strong>${scoreLabel}</strong><span>/ 100</span></div><div><span class="sleep-stat-label">Sleep score</span><span class="sleep-stat-note">Length, stages and disturbance</span></div></article>
      <article class="sleep-stat"><span class="sleep-stat-label">Time in bed</span><strong>${durationLabel(minutes.inBed)}</strong><span class="sleep-stat-note">${durationLabel(minutes.awake)} awake</span></article>
    </div>
    <article class="sleep-card sleep-chart-card">
      <div class="sleep-card-heading"><div><h3>Sleep stages</h3><p>How the night moved between awake, REM, light and deep sleep.</p></div><div class="sleep-legend" aria-label="Sleep stage legend">${Object.entries(STAGES).map(([key, stage]) => `<span><i style="background:var(${stage.color})"></i>${stage.label}</span>`).join('')}</div></div>
      ${timelineSvg(minutes, dateLabel)}${timelineSvg(minutes, dateLabel, true)}
      <p class="sleep-disclaimer">The imported record contains stage totals, not the original minute-by-minute transitions. This timeline distributes those totals across typical sleep cycles so the Fitbit-style view remains useful without suggesting false precision.</p>
    </article>
    <article class="sleep-card sleep-breakdown-card"><div class="sleep-card-heading"><div><h3>Time spent in each stage</h3><p>Stage percentages are shown against total time in bed.</p></div></div>${stageRows(minutes)}</article>`;

  return view;
}
