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
 * Redirects the browser to Google, then back to the app.
 *
 * The redirect target has to be in the project's Auth > URL Configuration
 * allow list, otherwise Supabase refuses and sends the user to the Site URL
 * instead. window.location.origin is used rather than a hard-coded domain so
 * localhost and the deployment both work without a build step.
 */
export async function googleAuthUrl() {
  const { data, error } = await requireClient().auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.origin,
      // Navigation is done by app.js so it can show a fallback link if the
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
