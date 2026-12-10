// ============================================================================
// app.js - boot, auth gate, data load, render, and the chrome around it.
//
// This is the only file that knows about both the DOM and the database. The view
// modules (tiles, charts-data, verdict, nav) are pure functions of a ctx object;
// swap any of them without touching data loading.
// ============================================================================

import { bindTooltip } from './charts.js';
import { computeWindows } from './windows.js';
import { buildCharts } from './charts-data.js';
import { buildTiles } from './tiles.js';
import { buildVerdict } from './verdict.js';
import { buildSleepView } from './sleep.js';
import { TABS, tabOfChart, tabOfTile, isTab, buildTabBar, markActiveTab } from './tabs.js';
import { buildWeekbar, buildSubtitle, buildFooter } from './nav.js';
import { loadDashboard, refreshFromGarmin, garminTokenExpiry } from './api.js';
import { buildRingBox } from './today.js';
import { fmtD } from './format.js';
import { initPull, startRunning, endRunning } from './pull.js';
import { getSession, signOut, adoptSessionFromUrl, onAuthStateChange } from './auth.js';
import { isConfigured, CONFIG_HELP } from './config.js';

const $ = (s) => document.querySelector(s);

// The one piece of state that is not derived: which pull we are showing.
let DATA = null;
// Which day the daily tabs (Sleep, Body Battery, Steps, Calories) show, and which week Home shows.
let DAY = null;
let WEEK_END = null;


// ---------------------------------------------------------------------------
// screens
// ---------------------------------------------------------------------------
// One screen at a time, and each one starts at the top. Signing in swaps the
// gate for the dashboard rather than stacking them, so the first thing you see
// is the dashboard's own header.
let currentScreen = null;

function show(screen) {
  $('#configGate').hidden = screen !== 'config';
  $('#emptyGate').hidden = screen !== 'empty';
  $('#dashboard').hidden = screen !== 'dashboard';
  $('#skeleton').hidden = true;

  if (screen !== currentScreen) {
    currentScreen = screen;
    window.scrollTo(0, 0);
  }
}

function showProblem(title, detail) {
  $('#emptyTitle').textContent = title;
  $('#emptyHint').textContent = detail || '';
  show('empty');
}

// ---------------------------------------------------------------------------
// render
// ---------------------------------------------------------------------------
function ctxFor(endDate) {
  return { ...computeWindows(DATA, endDate), M: DATA.meta, DAY: DAY || DATA.meta.window_end };
}

function render(endDate) {
  WEEK_END = endDate;
  const ctx = ctxFor(endDate);
  renderDayBar(ctx.DAY);
  updateBadge();

  $('#weekbar').replaceWith(buildWeekbar(DATA.meta, endDate, render));
  $('#sub').innerHTML = buildSubtitle(ctx);
  $('#foot').innerHTML = buildFooter(DATA.meta);
  $('#verdict').replaceWith(buildVerdict(ctx));
  $('#sleepView').replaceWith(buildSleepView(ctx));

  // Every chart and tile goes to exactly one view; unknown ones fall back to Home.
  const charts = buildCharts(ctx);
  const tiles = buildTiles(ctx);
  for (const { id } of TABS) {
    $('#charts-' + id).replaceChildren(...charts.filter((n) => tabOfChart(n) === id));
    $('#tiles-' + id).replaceChildren(...tiles.filter((n) => tabOfTile(n) === id));
  }
  for (const id of ['steps', 'calories', 'bb']) $('#today-' + id).replaceChildren(buildRingBox(ctx, id));
}

// ---------------------------------------------------------------------------
// day picker
// ---------------------------------------------------------------------------
const CHEVRON = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const shiftDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
function renderDayBar(day) {
  const M = DATA.meta;
  const wd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long' });
  const prev = shiftDay(day, -1), next = shiftDay(day, 1);
  const bar = $('#daybar');
  bar.innerHTML =
    `<button type="button" class="day-btn" data-step="-1" aria-label="Previous day"${prev < M.window_start ? ' disabled' : ''}>${CHEVRON('M15 5l-7 7 7 7')}</button>` +
    `<div class="day-label" aria-live="polite">${day === M.window_end ? 'Today' : wd(day)}<small>${wd(day)} ${fmtD(day)}</small></div>` +
    `<button type="button" class="day-btn" data-step="1" aria-label="Next day"${next > M.window_end ? ' disabled' : ''}>${CHEVRON('M9 5l7 7-7 7')}</button>`;
  bar.querySelectorAll('.day-btn').forEach((b) =>
    b.addEventListener('click', () => {
      DAY = shiftDay(day, Number(b.dataset.step));
      render(WEEK_END);
    })
  );
}

// A dot on the refresh icon when data is more than 6 hours old, or the Garmin token is close to expiry.
let tokenDays = null;
function updateBadge() {
  const dot = $('#refreshDot');
  const t = DATA && DATA.meta.pulled_at ? Date.parse(DATA.meta.pulled_at) : NaN;
  const stale = Number.isFinite(t) && Date.now() - t > 6 * 3600000;
  const expiring = tokenDays !== null && tokenDays <= WARN_DAYS;
  dot.hidden = !(stale || expiring);
  dot.classList.toggle('bad', tokenDays !== null && tokenDays <= 0);
  const why = tokenDays !== null && tokenDays <= 0 ? 'Garmin connection expired' : expiring ? 'Garmin connection expiring soon' : stale ? 'Data is more than 6 hours old' : '';
  $('#refreshBtn').title = why ? 'Refresh data: ' + why : 'Refresh data';
  if (!$('#refreshBtn').disabled) $('#refreshBtn').setAttribute('aria-label', 'Refresh data from Garmin' + (why ? '. ' + why : ''));
}

// ---------------------------------------------------------------------------
// tabs
// ---------------------------------------------------------------------------
// The tab lives in the URL hash so a reload or the back button lands on the
// same view, and each tab remembers where you had scrolled to.
let currentTab = null;
const scrollByTab = {};

function setTab(id, { fromHash = false } = {}) {
  if (!isTab(id)) id = 'home';
  if (id === currentTab) {
    if (!fromHash) window.scrollTo({ top: 0, behavior: 'instant' });
    return;
  }
  if (currentTab) scrollByTab[currentTab] = window.scrollY;
  currentTab = id;

  document.querySelectorAll('.view').forEach((v) => (v.hidden = v.dataset.view !== id));
  markActiveTab($('#tabbar'), id);
  document.body.dataset.tab = id;
  if (!fromHash) history.pushState(null, '', id === 'home' ? window.location.pathname + window.location.search : '#' + id);
  // A tap on the tab bar always opens the view at its top; back/forward restores where you were.
  window.scrollTo({ top: fromHash ? scrollByTab[id] || 0 : 0, behavior: 'instant' });
}

window.addEventListener('popstate', () => setTab(window.location.hash.slice(1), { fromHash: true }));

// ---------------------------------------------------------------------------
// data
// ---------------------------------------------------------------------------
async function load() {
  try {
    const data = await loadDashboard();
    if (!data) {
      showProblem(
        'No data yet',
        'There is no imported Garmin pull on this account. Sign in and use the Refresh data button on the dashboard to pull your Garmin data.'
      );
      return;
    }
    DATA = data;
    DAY = null;
    show('dashboard');
    render(DATA.meta.window_end);
    checkTokenExpiry();
  } catch (err) {
    console.error(err);
    showProblem('Could not load your data', err.message);
  }
}

// Warn two weeks before the Garmin MCP token lapses, and say how to renew it.
const WARN_DAYS = 14;
async function checkTokenExpiry() {
  const banner = $('#tokenBanner');
  const iso = await garminTokenExpiry();
  const ms = iso ? Date.parse(iso) : NaN;
  if (Number.isNaN(ms)) { tokenDays = null; updateBadge(); banner.hidden = true; return; }
  const days = Math.ceil((ms - Date.now()) / 86400000);
  tokenDays = days;
  updateBadge();
  if (days > WARN_DAYS) { banner.hidden = true; return; }
  banner.className = days <= 0 ? 'expired' : '';
  banner.replaceChildren(
    document.createTextNode(
      days <= 0
        ? 'Your Garmin connection has expired, so Refresh data will fail. Renew it by running '
        : `Your Garmin connection expires in ${days} day${days === 1 ? '' : 's'}. Renew it by running `
    ),
    Object.assign(document.createElement('code'), { textContent: 'node scripts/renew-garmin-token.mjs' }),
    document.createTextNode(' and signing in to Garmin when the page opens.')
  );
  banner.hidden = false;
}

// The password form and the Google redirect can both land here. Without a
// guard the OAuth return would run load() twice, because supabase-js fires
// SIGNED_IN while the form's own load() is still in flight.
let inFlight = null;
function loadOnce() {
  if (inFlight) return inFlight;
  inFlight = load().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

// After an OAuth return the tokens sit in the URL. They have been consumed by
// then, so strip them rather than leave them in the address bar or in history.
function tidyUrl() {
  if (!/[?#].*(access_token|refresh_token|code=|error)/.test(window.location.href)) return;
  window.history.replaceState({}, document.title, window.location.pathname);
}

// ---------------------------------------------------------------------------
// chrome
// ---------------------------------------------------------------------------
// One refresh, whether it was started by the button or by pulling down.
async function runRefresh() {
    const btn = $('#refreshBtn');
    const out = $('#refreshStatus');
    if (btn.disabled) return;
    btn.disabled = true;
    startRunning();
    btn.classList.add('spinning');
    btn.setAttribute('aria-label', 'Fetching from Garmin');
    out.textContent = 'Pulling the last 28 days from Garmin. This can take up to a minute.';
    out.style.color = 'var(--ink-2)';
    try {
      const r = await refreshFromGarmin();
      await load();
      const c = r.counts || {};
      const n = (v) => (Number.isFinite(v) ? v : 0);
      const missing = Array.isArray(r.warnings) ? r.warnings : [];
      out.textContent =
        `Updated: ${n(c.activities)} activities, ${n(c.sleep)} nights of sleep, ${n(c.body_battery)} Body Battery days, ${n(c.stats)} days of steps and calories, ${n(c.intensity_weeks)} weeks of intensity minutes.` +
        (missing.length ? ` Could not fetch: ${missing.join(', ')}.` : '');
      out.style.color = missing.length ? 'var(--warning)' : 'var(--good)';
      endRunning(missing.length ? `Updated, but could not fetch: ${missing.join(', ')}` : 'Updated ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), missing.length ? 'warn' : 'ok');
    } catch (err) {
      const hint = {
        mcp_auth: ' Check GARMIN_MCP_TOKEN on the function.',
        mcp_unreachable: ' Is the Garmin MCP server running?',
        rate_limited: ' The Garmin gateway limits how often it can be called.',
        empty: ' Re-run garmin-mcp-auth to renew the Garmin tokens.',
        not_configured: ' Set the function secrets (see README).',
      }[err.code] || '';
      out.textContent = 'Refresh failed: ' + err.message + hint + ' Your existing data is unchanged.';
      out.style.color = 'var(--critical)';
      endRunning('Refresh failed: ' + err.message + hint + ' Your data is unchanged.', 'bad');
    } finally {
      btn.disabled = false;
      btn.classList.remove('spinning');
      updateBadge();
    }
}

function wireChrome() {
  $('#refreshBtn').addEventListener('click', runRefresh);
  initPull({ pillEl: $('#pullPill'), onTrigger: runRefresh, isBusy: () => $('#refreshBtn').disabled });

  // Icon shows the theme you would switch to; the label says the same for screen readers.
  const isDark = () =>
    document.documentElement.getAttribute('data-theme') === 'dark' ||
    (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme:dark)').matches);
  const syncTheme = () => {
    const dark = isDark();
    $('#thBtn').setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    $('#thBtn').dataset.mode = dark ? 'dark' : 'light';
  };
  $('#thBtn').addEventListener('click', () => {
    document.documentElement.setAttribute('data-theme', isDark() ? 'light' : 'dark');
    syncTheme();
  });
  syncTheme();

  $('#signOutBtn').addEventListener('click', async () => {
    await signOut();
    DATA = null;
    window.location.replace('./login.html');
  });
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
const LOGIN_PAGE = './login.html';

async function boot() {
  bindTooltip($('#tt'));
  wireChrome();
  buildTabBar($('#tabbar'), (id) => setTab(id));
  setTab(window.location.hash.slice(1), { fromHash: true });

  if (!isConfigured) {
    $('#configMsg').textContent = CONFIG_HELP;
    show('config');
    return;
  }

  onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      DATA = null;
      window.location.replace(LOGIN_PAGE);
    }
  });

  try {
    // A session normally arrives already stored, because login.html adopts it
    // and sends you here. With no session there is nothing to show, so hand over
    // to the sign-in page rather than rendering an empty dashboard.
    const session = (window.__RETURN_URL__ ? await adoptSessionFromUrl() : null) || (await getSession());

    if (!session) {
      window.location.replace(LOGIN_PAGE);
      return;
    }

    tidyUrl();
    await loadOnce();
  } catch (err) {
    console.error(err);
    $('#configMsg').textContent = err.message;
    show('config');
  }
}

boot();
