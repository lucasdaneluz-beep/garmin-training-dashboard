// ============================================================================
// charts.js - the hand-rolled SVG chart engine from the original page. No chart
// library, no dependencies. Line, bar and stacked-bar charts, tooltips on hover,
// and a table fallback per chart for the table view.
//
// createChart(spec) returns a DOM node. The spec shape is unchanged from the
// original page; see buildCharts() in charts-data.js for the eight specs.
// ============================================================================

import { isDailyChart } from './tabs.js';
import { el } from './format.js';

const NS = 'http://www.w3.org/2000/svg';
const mk = (n, a) => {
  const e = document.createElementNS(NS, n);
  for (const k in a) e.setAttribute(k, a[k]);
  return e;
};

// The single shared tooltip node. bindTooltip() is called once at boot.
let TT = null;
export function bindTooltip(node) {
  TT = node;
  document.addEventListener('click', hideTT);
}

function showTT(html, ev) {
  if (!TT) return;
  TT.innerHTML = html;
  TT.style.opacity = 1;
  const r = TT.getBoundingClientRect();
  let x = ev.clientX + 14;
  let y = ev.clientY - r.height - 10;
  if (x + r.width > innerWidth - 8) x = ev.clientX - r.width - 14;
  if (y < 8) y = ev.clientY + 16;
  TT.style.left = x + 'px';
  TT.style.top = y + 'px';
}

function hideTT() {
  if (TT) TT.style.opacity = 0;
}

function barPath(x, y, w, h, r) {
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}L${x},${y + r}Q${x},${y} ${x + r},${y}L${x + w - r},${y}Q${x + w},${y} ${x + w},${y + r}L${x + w},${y + h}Z`;
}

export function createChart(spec) {
  const card = el('div', 'card');
  card.dataset.k = spec.title;
  card.append(el('h3', null, spec.title));

  // Daily tabs show per-day data only: drop 7-day averages, 7-day reference lines
  // and rolling weekly series. Home keeps them.
  if (isDailyChart(spec.title)) {
    const weekly = (t) => /\b7-day\b/i.test(String(t ?? ''));
    spec = {
      ...spec,
      stats: spec.stats && spec.stats.filter((x) => !weekly(x.k)),
      refs: spec.refs && spec.refs.filter((r) => !weekly(r.label)),
      series: spec.series.filter((sr) => !weekly(sr.name)),
      sub: weekly(spec.sub) ? undefined : spec.sub,
      statsNote: weekly(spec.statsNote) ? undefined : spec.statsNote,
    };
    card.dataset.daily = '1';
  }

  // Nothing to plot (for example a metric the last refresh did not fetch): say so
  // rather than draw an axis made of NaN. A series of only null/NaN counts as empty.
  const plottable = spec.series.some((sr) => sr.pts.some((p) => Number.isFinite(p.y)));
  if (!plottable) {
    card.append(el('p', 'sub', 'No data in this window.'));
    return card;
  }
  // Reference lines computed from an empty window come through as null: drop them.
  if (spec.refs) spec.refs = spec.refs.filter((r) => Number.isFinite(r.y));

  if (spec.series.length > 1) {
    const lg = el('div', 'legend');
    lg.innerHTML = spec.series
      .map((s) => `<span><i style="background:var(${s.v})"></i>${s.name}</span>`)
      .join('');
    card.append(lg);
  }

  const W = 560;
  const H = spec.h || 212;
  const P = { l: 40, r: 52, t: 18, b: 28 };
  const pw = W - P.l - P.r;
  const ph = H - P.t - P.b;

  const svg = mk('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': spec.title });
  const isStack = spec.type === 'stack';

  const totals = isStack
    ? spec.series[0].pts.map((_, i) => spec.series.reduce((a, sr) => a + (sr.pts[i].y || 0), 0))
    : null;

  const allY = isStack
    ? totals
    : spec.series.flatMap((s) => s.pts.map((p) => p.y)).filter((v) => v !== null);

  let lo = spec.type === 'bar' || isStack ? 0 : Math.min(...allY);
  let hi = Math.max(...allY);
  if (spec.band) {
    lo = Math.min(lo, spec.band[0]);
    hi = Math.max(hi, spec.band[1]);
  }
  if (spec.refs) spec.refs.forEach((r) => { lo = Math.min(lo, r.y); hi = Math.max(hi, r.y); });

  const sp = hi - lo || 1;
  if (spec.type !== 'bar' && !isStack) {
    lo -= sp * 0.14;
    hi += sp * 0.14;
  } else {
    hi += sp * 0.16;
  }

  const Y = (v) => P.t + ph - ((v - lo) / (hi - lo)) * ph;
  const n = spec.series[0].pts.length;
  const bw = pw / n;
  const RL = []; // right-margin labels, de-collided before render
  const X = (i) => P.l + bw * i + bw / 2;

  // gridlines + y ticks
  for (let g = 0; g <= 3; g++) {
    const v = lo + ((hi - lo) * g) / 3;
    const y = Y(v);
    svg.append(mk('line', { x1: P.l, x2: P.l + pw, y1: y, y2: y, stroke: 'var(--grid)', 'stroke-width': 1 }));
    svg.append(
      Object.assign(
        mk('text', {
          x: P.l - 7,
          y: y + 3.5,
          'text-anchor': 'end',
          'font-size': 9.5,
          fill: 'var(--ink-2)',
          'font-variant-numeric': 'tabular-nums',
        }),
        { textContent: spec.ytick ? spec.ytick(v) : Math.round(v * 10) / 10 }
      )
    );
  }

  if (spec.band) {
    const y1 = Y(spec.band[1]);
    const y2 = Y(spec.band[0]);
    svg.append(mk('rect', { x: P.l, y: y1, width: pw, height: Math.max(1, y2 - y1), fill: 'var(--band)' }));
    if (spec.bandLabel) RL.push({ y: (y1 + y2) / 2, t: spec.bandLabel, f: 'var(--series-1)' });
  }

  (spec.refs || []).forEach((r) => {
    const y = Y(r.y);
    svg.append(
      mk('line', {
        x1: P.l,
        x2: P.l + pw,
        y1: y,
        y2: y,
        stroke: `var(${r.v || '--ink-2'})`,
        'stroke-width': 1.5,
        'stroke-dasharray': '4 4',
        opacity: 0.8,
      })
    );
    RL.push({ y, t: r.label, f: `var(${r.v || '--ink-2'})` });
  });

  const baseY = Y(spec.type === 'bar' || isStack ? 0 : lo);
  svg.append(mk('line', { x1: P.l, x2: P.l + pw, y1: baseY, y2: baseY, stroke: 'var(--axis)', 'stroke-width': 1 }));

  if (spec.type === 'bar') {
    const s = spec.series[0];
    const w = Math.min(30, bw * 0.6);
    s.pts.forEach((p, i) => {
      if (p.y === null) return;
      const h = Math.max(1, Y(0) - Y(p.y));
      const x = X(i) - w / 2;
      svg.append(mk('path', { d: barPath(x, Y(p.y), w, h, 4), fill: `var(${p.v || s.v})` }));
      if (spec.labelBars)
        svg.append(
          Object.assign(
            mk('text', {
              x: X(i),
              y: Y(p.y) - 6,
              'text-anchor': 'middle',
              'font-size': 9.5,
              fill: 'var(--ink)',
              'font-weight': 600,
            }),
            { textContent: spec.fmt(p.y) }
          )
        );
    });
  } else if (isStack) {
    const w = Math.min(30, bw * 0.6);
    spec.series[0].pts.forEach((p, i) => {
      let acc = 0;
      spec.series.forEach((sr, si) => {
        const v = sr.pts[i].y || 0;
        if (v <= 0) { acc += v; return; }
        const yTop = Y(acc + v);
        const yBot = Y(acc);
        const h = Math.max(1, yBot - yTop - (si ? 2 : 0));
        const top = si === spec.series.length - 1;
        svg.append(mk('path', { d: barPath(X(i) - w / 2, yTop, w, h, top ? 4 : 0), fill: `var(${sr.v})` }));
        acc += v;
      });
    });
  } else {
    spec.series.forEach((s) => {
      let d = '';
      let open = false;
      s.pts.forEach((p, i) => {
        if (p.y === null) { open = false; return; }
        d += (open ? 'L' : 'M') + X(i) + ',' + Y(p.y);
        open = true;
      });
      svg.append(
        mk('path', {
          d,
          fill: 'none',
          stroke: `var(${s.v})`,
          'stroke-width': 2,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        })
      );
      if (spec.markers !== false)
        s.pts.forEach((p, i) => {
          if (p.y === null) return;
          svg.append(
            mk('circle', {
              cx: X(i),
              cy: Y(p.y),
              r: 4,
              fill: `var(${s.v})`,
              stroke: 'var(--surface-1)',
              'stroke-width': 2,
            })
          );
        });
      const last = [...s.pts].reverse().find((p) => p.y !== null);
      if (last) RL.push({ y: Y(last.y), t: spec.endLabel ? spec.endLabel(s, last) : spec.fmt(last.y), f: `var(${s.v})`, w: 650 });
    });
  }

  // right-margin labels: push apart so nothing overlaps
  RL.sort((a, b) => a.y - b.y);
  const GAP = 13;
  for (let i = 1; i < RL.length; i++) if (RL[i].y - RL[i - 1].y < GAP) RL[i].y = RL[i - 1].y + GAP;
  const over = RL.length ? RL[RL.length - 1].y - (P.t + ph) : 0;
  if (over > 0) RL.forEach((r) => (r.y -= over));
  RL.forEach((r) =>
    svg.append(
      Object.assign(
        mk('text', { x: P.l + pw + 6, y: r.y + 3.5, 'font-size': 9.5, fill: r.f, 'font-weight': r.w || 600 }),
        { textContent: r.t }
      )
    )
  );

  // x labels
  const every = spec.xEvery || 1;
  spec.series[0].pts.forEach((p, i) => {
    if (i % every) return;
    svg.append(
      Object.assign(
        mk('text', { x: X(i), y: H - 9, 'text-anchor': 'middle', 'font-size': 9, fill: 'var(--ink-2)' }),
        { textContent: p.x }
      )
    );
  });

  // hover hit areas
  spec.series[0].pts.forEach((p, i) => {
    const hit = mk('rect', { x: P.l + bw * i, y: P.t, width: bw, height: ph, fill: 'transparent', style: 'cursor:crosshair' });
    const rows = spec.series
      .map((s) => {
        const q = s.pts[i];
        return q.y === null
          ? `<div class="r" style="color:var(--ink-2)"><i style="background:var(${s.v})"></i>${s.name} &middot; no reading</div>`
          : `<div class="r"><i style="background:var(${s.v})"></i>${s.name} &middot; <b style="display:inline;color:var(--ink);font-weight:650">${spec.fmt(q.y)}</b></div>`;
      })
      .join('');
    const tot = isStack
      ? `<div class="r" style="margin-top:3px;padding-top:3px;border-top:1px solid var(--grid)">Total ${spec.fmt(totals[i])}</div>`
      : '';
    const html = `<b>${p.full || p.x}</b>${rows}${tot}`;
    hit.addEventListener('mousemove', (e) => showTT(html, e));
    hit.addEventListener('mouseleave', hideTT);
    // Touch screens have no hover: a tap shows the tooltip, a tap elsewhere hides it.
    hit.addEventListener('click', (e) => { e.stopPropagation(); showTT(html, e); });
    svg.append(hit);
  });

  const plot = el('div', 'plot');
  plot.append(svg);
  card.append(plot);

  if (spec.stats) {
    const sb = el('div', 'cfacts');
    // A stat built from no data would print "null"; show a dash instead.
    const clean = (v) => String(v).replace(/\b(null|undefined|NaN)\b/g, '–');
    sb.innerHTML = spec.stats.map((x) => `<span>${x.k} <b>${clean(x.v)}</b></span>`).join('');
    card.append(sb);
  }

  const noteTxt = [spec.sub, spec.statsNote].filter(Boolean).join(' ');
  if (noteTxt) card.append(el('div', 'cnote', noteTxt));

  // table view (accessibility + the light-mode contrast relief rule)
  const tw = el('div', 'tablewrap');
  tw.innerHTML =
    `<table><thead><tr><th>${spec.xHead || 'Date'}</th>${spec.series
      .map((s) => `<th>${s.name}</th>`)
      .join('')}</tr></thead><tbody>` +
    spec.series[0].pts
      .map(
        (p, i) =>
          `<tr><td>${p.full || p.x}</td>${spec.series
            .map((s) => `<td>${s.pts[i].y === null ? '–' : spec.fmt(s.pts[i].y)}</td>`)
            .join('')}</tr>`
      )
      .join('') +
    `</tbody></table>`;
  card.append(tw);

  return card;
}
