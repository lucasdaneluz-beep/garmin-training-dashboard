// ============================================================================
// auth.js - a thin wrapper over Supabase Auth (email + password).
//
// Sessions are stored by supabase-js in localStorage and refreshed in the
// background. Nothing here decides what data is visible; that is RLS's job.
// ============================================================================

import { requireClient } from './supabase.js';

export async function getSession() {
  const { data, error } = await requireClient().auth.getSession();
  if (error) throw error;
  return data.session || null;
}

export async function signIn(email, password) {
  const { data, error } = await requireClient().auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

export async function signOut() {
  const { error } = await requireClient().auth.signOut();
  if (error) throw error;
}

/**
 * Builds the URL that starts the Google flow.
 *
 * The return target is the sign-in page, not the dashboard: login.js adopts the
 * session there and then replaces itself with the dashboard, so a failed
 * exchange can be reported on a page that is set up to report it.
 *
 * It has to be in the project's Auth > URL Configuration allow list, otherwise
 * Supabase sends the user to the Site URL instead. window.location.origin is
 * used rather than a hard-coded domain so localhost and the deployment both
 * work without a build step.
 */
export async function googleAuthUrl() {
  const { data, error } = await requireClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin + '/login.html',
      // Navigation is done by the caller so it can show a fallback link if the
      // redirect never happens.
      skipBrowserRedirect: true,
      // Forces the account chooser. Without it Google reuses whatever session
      // the browser has, which can wedge on a previous half-finished attempt.
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error) throw error;
  return data.url;
}

export function onAuthStateChange(handler) {
  const { data } = requireClient().auth.onAuthStateChange((event, session) => handler(event, session));
  return () => data.subscription.unsubscribe();
}

/**
 * Turns the return from an OAuth provider into a stored session.
 *
 * supabase-js is configured with detectSessionInUrl: false, because its own
 * handling hides failures - the page just shows the sign-in form again. Here
 * every branch either returns a session or throws something the gate can print.
 *
 * window.__RETURN_URL__ is set by an inline script in index.html, before any
 * module loads, so the URL is seen even if something rewrites it early.
 */
export async function adoptSessionFromUrl() {
  const raw = window.__RETURN_URL__ || window.location.href;
  const client = requireClient();

  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  const hash = new URLSearchParams(url.hash.replace(/^#/, ''));
  const query = url.searchParams;
  const get = (key) => query.get(key) || hash.get(key);

  const error = get('error');
  const description = get('error_description');
  if (error || description) {
    const code = get('error_code');
    throw new Error([description || error, code && `(${code})`].filter(Boolean).join(' '));
  }

  // Implicit flow: Supabase appends the tokens to the fragment.
  const accessToken = hash.get('access_token');
  const refreshToken = hash.get('refresh_token');
  if (accessToken && refreshToken) {
    const { data, error: err } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (err) throw err;
    return data.session;
  }

  // PKCE flow, in case the project is ever switched to it.
  const code = query.get('code');
  if (code) {
    const { data, error: err } = await client.auth.exchangeCodeForSession(code);
    if (err) throw err;
    return data.session;
  }

  return null;
}
