// ============================================================================
// login.js - the sign-in page. Nothing here touches the database.
//
// The dashboard is a different document (index.html). This page exists to get a
// session and then leave: on success it replaces itself with the dashboard, so
// you never see a sign-in card sitting above your data.
// ============================================================================

import { getSession, signIn, googleAuthUrl, adoptSessionFromUrl } from './auth.js';
import { isConfigured, CONFIG_HELP } from './config.js';

const DASHBOARD = './';

const $ = (sel) => document.querySelector(sel);

function message(text, kind) {
  const el = $('#authMsg');
  el.className = 'gate-msg' + (kind ? ' ' + kind : '');
  el.textContent = text || '';
}

// Leaves no token, code or error in the address bar or in history.
function tidyUrl() {
  if (!/[?#].*(access_token|refresh_token|code=|error)/.test(window.location.href)) return;
  window.history.replaceState({}, document.title, window.location.pathname);
}

function goToDashboard() {
  window.location.replace(DASHBOARD);
}

async function boot() {
  if (!isConfigured) {
    message(CONFIG_HELP, 'err');
    $('#signInForm').hidden = true;
    $('#googleBtn').hidden = true;
    return;
  }

  // Coming back from Google. adoptSessionFromUrl either stores the session or
  // throws something worth showing.
  let session = null;
  if (window.__RETURN_URL__) {
    try {
      session = await adoptSessionFromUrl();
      tidyUrl();
      if (session) {
        goToDashboard();
        return;
      }
      message('Google sent you back, but the sign-in did not complete. Try again.', 'err');
    } catch (err) {
      message('Google sign-in failed: ' + (err.message || err), 'err');
      tidyUrl();
      return;
    }
  }

  // Already signed in - skip the form entirely.
  try {
    if (!session) session = await getSession();
  } catch (err) {
    message(err.message || String(err), 'err');
    return;
  }
  if (session) {
    goToDashboard();
    return;
  }

  $('#signInForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    message('Signing in…');
    $('#signInBtn').disabled = true;
    try {
      await signIn($('#email').value.trim(), $('#password').value);
      goToDashboard();
    } catch (err) {
      message(err.message || 'Sign-in failed.', 'err');
      $('#signInBtn').disabled = false;
    }
  });

  $('#googleBtn').addEventListener('click', async () => {
    message('Taking you to Google…');
    $('#googleBtn').disabled = true;

    let url;
    try {
      url = await googleAuthUrl();
    } catch (err) {
      message(err.message || 'Google sign-in could not start.', 'err');
      $('#googleBtn').disabled = false;
      return;
    }

    // If the redirect is blocked by an extension, the page would sit there with
    // no explanation. Offer the raw link instead.
    setTimeout(() => {
      message('Google did not open. ');
      const a = document.createElement('a');
      a.href = url;
      a.textContent = 'Open the sign-in page directly';
      a.style.color = 'var(--series-1)';
      $('#authMsg').append(a);
      $('#googleBtn').disabled = false;
    }, 6000);

    window.location.assign(url);
  });
}

boot();
