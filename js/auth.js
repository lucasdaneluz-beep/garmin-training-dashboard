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

export function onAuthStateChange(handler) {
  const { data } = requireClient().auth.onAuthStateChange((event, session) => handler(event, session));
  return () => data.subscription.unsubscribe();
}
