// ============================================================================
// tabs.js - the bottom tab bar and the map from each chart/tile to its tab.
//
// Charts and tiles are still built by charts-data.js and tiles.js. Each carries
// a data-k attribute (its title or label); this file decides which view it
// lives in. Anything not listed falls back to Home, so nothing can be dropped.
// ============================================================================

import { el } from './format.js';

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;

export const TABS = [
  { id: 'home', label: 'Home', icon: svg('<path d="M4 11.5 12 4l8 7.5"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>') },
  { id: 'sleep', label: 'Sleep', icon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/>') },
  { id: 'bb', label: 'Body Battery', icon: svg('<rect x="3" y="7" width="16" height="10" rx="2.5"/><path d="M21 10.5v3"/><path d="M13 9.5 10 12.2h3L10.5 15"/>') },
  { id: 'steps', label: 'Steps', icon: svg('<path d="M8 4c2 0 3 1.6 3 4s-1 4-3 4-3-1.6-3-4 1-4 3-4Z"/><path d="M5.5 15.5h5"/><path d="M16 11c2 0 3 1.6 3 4s-1 4-3 4-3-1.6-3-4 1-4 3-4Z"/>') },
  { id: 'calories', label: 'Calories', icon: svg('<path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-3-1-6 1-9Z"/>') },
];

const CHARTS = {
  'Weekly running volume vs target': 'home',
  'Intensity minutes per week': 'home',
  'Overnight HRV, nightly vs rolling baseline': 'sleep',
  'Sleep duration': 'sleep',
  'Sleep stages and score': 'sleep',
  'Resting heart rate': 'sleep',
  'Sleep respiration rate': 'sleep',
  'Body Battery charged vs drained': 'bb',
  'Daily steps': 'steps',
  'Daily calories burned': 'calories',
};

const TILES = {
  'Running volume': 'home',
  'Longest run': 'home',
  'VO₂ max (running)': 'home',
  'Predicted half marathon': 'home',
  'Overnight HRV': 'sleep',
  'Sleep duration': 'sleep',
  'Sleep score': 'sleep',
  'Time awake in bed': 'sleep',
  'Deep sleep': 'sleep',
  'REM sleep': 'sleep',
  'Resting HR': 'sleep',
  'Sleep respiration': 'sleep',
  'Sleep stress': 'sleep',
  'Body Battery charged': 'bb',
  Steps: 'steps',
  'Calories burned': 'calories',
};

export const tabOfChart = (node) => CHARTS[node.dataset.k] || 'home';
export const tabOfTile = (node) => TILES[node.dataset.k] || 'home';
// Everything outside Home is daily-only: no 7-day aggregates or weekly bars.
export const isDailyChart = (title) => (CHARTS[title] || 'home') !== 'home';
export const isDailyTile = (label) => (TILES[label] || 'home') !== 'home';
export const isTab = (id) => TABS.some((t) => t.id === id);

/** Fill the bar and report taps. The active tab is marked by colour, a bar and aria-current. */
export function buildTabBar(container, onSelect) {
  const row = el('div', 'tabs');
  for (const t of TABS) {
    const b = el('button', 'tab');
    b.type = 'button';
    b.dataset.tab = t.id;
    b.innerHTML = `${t.icon}<span>${t.label}</span>`;
    b.addEventListener('click', () => onSelect(t.id));
    row.append(b);
  }
  container.replaceChildren(row);
}

export function markActiveTab(container, id) {
  container.querySelectorAll('.tab').forEach((b) => {
    if (b.dataset.tab === id) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
}
