import { el, int } from './format.js';
import { showTT } from './charts.js';

// Daily goals the rings are measured against. Garmin's own step goal is not part
// of the refresh data, so these are fixed here. Calories has no goal in the data,
// so its ring is measured against the 28-day average and says so.
export const GOALS = { steps: 10000, bbMax: 100 };

const NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  steps: '<ellipse cx="7.5" cy="10.5" rx="2.6" ry="3.7"/><ellipse cx="7.5" cy="18" rx="2" ry="2.3"/><ellipse cx="16.5" cy="6" rx="2.6" ry="3.7"/><ellipse cx="16.5" cy="13.6" rx="2" ry="2.3"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  gauge: '<path d="M4.5 17a8.5 8.5 0 1 1 15 0"/><path d="M12 17l3.5-5"/>',
  flame: '<path d="M12 3c.8 3.2 5 5.2 5 10a5 5 0 0 1-10 0c0-2 .9-3.2 2-4.2 0 1.8.9 2.8 2 2.8-.6-3-.6-5.4 1-8.6z"/>',
  battery: '<rect x="3" y="7" width="16" height="10" rx="2.5"/><path d="M21 10.5v3"/><path d="M12 8.8l-2.4 3.4h3.6L10.8 15.4"/>',
};

// A finite number or null. Number(null) is 0, so null/''/undefined are screened out first.
export const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

// One Fitbit-style ring: a 270 degree arc open at the bottom, symbol at the top
// of the centre, the figure under it, the label beneath the ring.
//   value/goal  numbers or null (null -> "–" and an empty ring)
//   noun        for the accessible label, e.g. "Steps today"
//   goalText    shown under the label when there is a goal ("Goal 10,000")
//   tip         extra tooltip line
export function ring({ icon, color, value, goal, unit = '', label, noun, goalText, goalNote = '', decimals = null, tip = '' }) {
  const v = num(value), g = num(goal);
  const frac = v !== null && g ? Math.max(0, Math.min(1, v / g)) : 0;
  const R = 50, C = 2 * Math.PI * R, L = 0.75 * C;
  const f = (x) => (decimals === null ? int(x) : Number(x).toFixed(decimals));
  const fg = (x) => (Number.isInteger(Number(x)) ? int(x) : Number(x).toFixed(decimals ?? 1));
  const shown = v === null ? '–' : f(v);

  const btn = el('button', 'ring-btn');
  btn.type = 'button';
  const aria = v === null ? `${noun}: no data` : `${noun}: ${f(v)}${g ? ` of ${fg(g)}` : ''}${unit ? ' ' + unit : ''}${g && goalNote ? ` (${goalNote})` : ''}`;
  btn.setAttribute('aria-label', aria);
  btn.style.setProperty('--ring-color', `var(${color})`);
  btn.innerHTML = `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <circle class="ring-track" cx="60" cy="60" r="${R}" stroke-dasharray="${L.toFixed(2)} ${C.toFixed(2)}" transform="rotate(135 60 60)"/>
      <circle class="ring-fill" cx="60" cy="60" r="${R}" stroke-dasharray="${(frac * L).toFixed(2)} ${C.toFixed(2)}" transform="rotate(135 60 60)"/>
      <g class="ring-icon" transform="translate(45 19) scale(1.25)">${ICONS[icon]}</g>
      <text class="ring-num" x="60" y="72" text-anchor="middle">${shown}</text>
      ${unit ? `<text class="ring-unit" x="60" y="88" text-anchor="middle">${unit}</text>` : ''}
    </svg>
    <span class="ring-label">${label}</span>${goalText ? `<span class="ring-goal">${goalText}</span>` : ''}`;

  const html = `<b>${noun}</b><br>${v === null ? 'No data' : `${f(v)}${unit ? ' ' + unit : ''}${g ? ` of ${fg(g)} (${Math.round((v / g) * 100)}%)${goalNote ? ', ' + goalNote : ''}` : ''}`}${tip ? '<br>' + tip : ''}`;
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    // A keyboard "click" has no pointer position; anchor to the ring instead.
    const r = btn.getBoundingClientRect();
    showTT(html, e.clientX || e.clientY ? e : { clientX: r.x + r.width / 2, clientY: r.y });
  });
  return btn;
}
