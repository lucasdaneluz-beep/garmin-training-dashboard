// ============================================================================
// supabase.js - one client instance for the whole page.
//
// Created with the anon key only. Every query it makes travels with the signed
// in user's access token, and Postgres applies the RLS policies to that token's
// auth.uid(). There is no privileged path from this file.
// ============================================================================

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, isConfigured, CONFIG_HELP } from './config.js';

export const supabase = isConfigured
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // Off on purpose. When supabase-js handles the return from a provider
        // itself, a failed exchange is swallowed: initialisation gives up,
        // getSession() reports "no session", and the page shows the sign-in
        // form again with no explanation. auth.js reads the URL instead, so a
        // failure is a message rather than a mystery.
        detectSessionInUrl: false,
      },
    })
  : null;

export function requireClient() {
  if (!supabase) throw new Error('Supabase is not configured. ' + CONFIG_HELP);
  return supabase;
}
