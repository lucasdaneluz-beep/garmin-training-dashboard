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
import { buildWeekbar, buildSubtitle, buildFooter } from './nav.js';
import { loadDashboard, importPull } from './api.js';
import { getSession, signIn, signOut, googleAuthUrl, onAuthStateChange } from './auth.js';
import { isConfigured, CONFIG_HELP } from './config.js';

const $ = (s) => document.querySelector(s);

const PROMPT = 'Re-pull my Garmin data for the last 28 days and give me an updated GARMIN_DATA block for my training dashboard.';

// The one piece of state that is not derived: which pull we are showing.
let DATA = null;

// OAuth failures come back from Supabase as ?error=...&error_description=...
// (query string) and, from some providers, in the hash. supabase-js consumes
// the hash when it is imported, so this is read once, as early as possible, and
// shown on the gate. Without it a failed Google round-trip just lands back on
// the sign-in form and looks like nothing happened.
const AUTH_ERROR = (() => {
  const read = (raw) => new URLSearchParams(raw.replace(/^[?#]/, ''));
  const params = [read(window.location.search), read(window.location.hash)];
  const get = (key) => {
    for (const p of params) {
      const v = p.get(key);
      if (v) return v;
    }
    return '';
  };
  const error = get('error');
  const description = get('error_description').replace(/\+/g, ' ');
  const code = get('error_code');
  if (!error && !description) return '';
  return [description || error, code && `(${code})`].filter(Boolean).join(' ');
})();

// True when the URL looks like a return from an auth provider: implicit-flow
// tokens in the hash, or a PKCE code in the query. If neither produced a
// session, the exchange failed, and saying so beats a silent gate.
const CAME_BACK_FROM_AUTH = /[?#].*(access_token|code=)/.test(window.location.href);


// ---------------------------------------------------------------------------
// screens
// ---------------------------------------------------------------------------
function show(screen) {
  $('#authGate').hidden = screen !== 'auth';
  $('#configGate').hidden = screen !== 'config';
  $('#emptyGate').hidden = screen !== 'empty';
  $('#dashboard').hidden = screen !== 'dashboard';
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
  return { ...computeWindows(DATA, endDate), M: DATA.meta };
}

function render(endDate) {
  const ctx = ctxFor(endDate);

  $('#weekbar').replaceWith(buildWeekbar(DATA.meta, endDate, render));
  $('#sub').innerHTML = buildSubtitle(ctx);
  $('#foot').innerHTML = buildFooter(DATA.meta);
  $('#verdict').replaceWith(buildVerdict(ctx));

  const charts = $('#charts');
  charts.replaceChildren(...buildCharts(ctx));

  const tiles = $('#tiles');
  tiles.replaceChildren(...buildTiles(ctx));
}

// ---------------------------------------------------------------------------
// data
// ---------------------------------------------------------------------------
async function load() {
  try {
    const data = await loadDashboard();
    if (!data) {
      showProblem(
        'No data yet',
        'There is no imported Garmin pull on this account. Sign in and use Refresh data on the dashboard to paste a GARMIN_DATA block.'
      );
      return;
    }
    DATA = data;
    show('dashboard');
    render(DATA.meta.window_end);
  } catch (err) {
    console.error(err);
    showProblem('Could not load your data', err.message);
  }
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

// Validation is the original page's own, unchanged: a payload it would have
// refused to render is refused here before it ever reaches the database.
function validatePayload(p) {
  if (!p || !p.meta || !Array.isArray(p.activities) || !Array.isArray(p.sleep) || !Array.isArray(p.hrv))
    return 'That JSON is missing meta, activities, sleep or hrv.';

  for (const k of ['window_start', 'window_end', 'weekly_target_km', 'pulled'])
    if (p.meta[k] === undefined) return 'meta.' + k + ' is missing, so the page cannot work out its windows.';

  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.meta.window_end) || !/^\d{4}-\d{2}-\d{2}$/.test(p.meta.window_start))
    return 'meta.window_start and meta.window_end both need to look like 2026-12-09.';

  return null;
}

async function applyPasted(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return 'That is not valid JSON. ' + err.message;
  }

  const problem = validatePayload(parsed);
  if (problem) return problem;

  try {
    await importPull(parsed);
  } catch (err) {
    return 'The database rejected that import. ' + err.message;
  }

  await load();
  return null;
}

// ---------------------------------------------------------------------------
// chrome
// ---------------------------------------------------------------------------
function wireChrome() {
  $('#refreshBtn').addEventListener('click', () => {
    const p = $('#refreshPanel');
    p.classList.toggle('open');
    $('#refreshBtn').textContent = p.classList.contains('open') ? 'Close' : 'Refresh data';
  });

  $('#applyBtn').addEventListener('click', async () => {
    const out = $('#refreshMsg');
    out.textContent = 'Saving…';
    out.style.color = 'var(--ink-2)';

    const msg = await applyPasted($('#pasteBox').value.trim());
    out.textContent = msg || 'Done. That pull is saved to your account and everything on the page has been rebuilt from it.';
    out.style.color = msg ? 'var(--critical)' : 'var(--good)';

    if (!msg) {
      $('#refreshPanel').classList.remove('open');
      $('#refreshBtn').textContent = 'Refresh data';
      $('#pasteBox').value = '';
    }
  });

  $('#copyBtn').addEventListener('click', () => {
    const out = $('#refreshMsg');
    navigator.clipboard.writeText(PROMPT).then(
      () => {
        out.textContent = 'Prompt copied. Paste it into your chat with Claude.';
        out.style.color = 'var(--good)';
      },
      () => {
        out.textContent = 'Copying was blocked. The prompt is in the box above, copy it by hand.';
        out.style.color = 'var(--warning)';
      }
    );
  });

  $('#tblBtn').addEventListener('click', (e) => {
    document.body.classList.toggle('tables');
    e.target.textContent = document.body.classList.contains('tables') ? 'Chart view' : 'Table view';
  });

  $('#thBtn').addEventListener('click', (e) => {
    const dark =
      document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme:dark)').matches);
    document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
    e.target.textContent = dark ? 'Dark' : 'Light';
  });

  $('#thBtn').textContent = matchMedia('(prefers-color-scheme:dark)').matches ? 'Light' : 'Dark';
  $('#promptText').textContent = PROMPT;

  $('#signOutBtn').addEventListener('click', async () => {
    await signOut();
    DATA = null;
    show('auth');
  });

  $('#signInForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = $('#authMsg');
    msg.className = 'gate-msg';
    msg.textContent = 'Signing in…';
    $('#signInBtn').disabled = true;

    try {
      await signIn($('#email').value.trim(), $('#password').value);
      msg.textContent = '';
      $('#password').value = '';
      await loadOnce();
    } catch (err) {
      msg.className = 'gate-msg err';
      msg.textContent = err.message || 'Sign-in failed.';
    } finally {
      $('#signInBtn').disabled = false;
    }
  });

  $('#googleBtn').addEventListener('click', async () => {
    const msg = $('#authMsg');
    msg.className = 'gate-msg';
    msg.textContent = 'Taking you to Google…';
    $('#googleBtn').disabled = true;

    let url;
    try {
      url = await googleAuthUrl();
    } catch (err) {
      msg.className = 'gate-msg err';
      msg.textContent = err.message || 'Google sign-in could not start.';
      $('#googleBtn').disabled = false;
      return;
    }

    // If the redirect is blocked by an extension or a stale Google session the
    // page simply sits there. Give a link instead of leaving a spinner.
    const watchdog = setTimeout(() => {
      msg.className = 'gate-msg err';
      msg.textContent = 'Google did not open. ';
      const a = document.createElement('a');
      a.href = url;
      a.textContent = 'Open the sign-in page directly';
      a.style.color = 'var(--series-1)';
      msg.append(a);
      msg.append(document.createTextNode('. If that stalls too, clear cookies for accounts.google.com.'));
      $('#googleBtn').disabled = false;
    }, 6000);

    window.addEventListener('pagehide', () => clearTimeout(watchdog), { once: true });
    window.location.assign(url);
  });
}

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------
async function boot() {
  bindTooltip($('#tt'));
  wireChrome();

  if (!isConfigured) {
    $('#configMsg').textContent = CONFIG_HELP;
    show('config');
    return;
  }

  onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      DATA = null;
      show('auth');
      return;
    }
    // Fires on the Google redirect return, and on the password form (where
    // loadOnce() is already running, so this is a no-op).
    if (event === 'SIGNED_IN' && !DATA) {
      tidyUrl();
      loadOnce();
    }
  });

  try {
    const session = await getSession();
    if (!session) {
      show('auth');
      const msg = $('#authMsg');
      if (AUTH_ERROR) {
        msg.className = 'gate-msg err';
        msg.textContent = 'Google sign-in failed: ' + AUTH_ERROR;
      } else if (CAME_BACK_FROM_AUTH) {
        msg.className = 'gate-msg err';
        msg.textContent = 'Google sent you back, but the sign-in did not complete. Try again.';
      }
      if (AUTH_ERROR || CAME_BACK_FROM_AUTH) tidyUrl();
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
