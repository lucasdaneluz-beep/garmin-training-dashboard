// ============================================================================
// config.js - where the Supabase connection details come from.
//
// The anon (public) key is the ONLY key that may appear here. It is designed to
// be shipped to a browser: it identifies your project, it does not authorise
// anything. What a request may actually read or write is decided by the RLS
// policies in supabase/migrations/0002_rls.sql.
//
// The service_role key bypasses RLS entirely and MUST NEVER be put in this file
// or anywhere else the browser can fetch. See README.md.
//
// Values arrive from a <script> injected by scripts/dev-server.mjs (from .env),
// or from a literal below for a static deploy.
// ============================================================================

const env = globalThis.__ENV__ || {};

export const SUPABASE_URL = env.SUPABASE_URL || '';
export const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY || '';

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const CONFIG_HELP =
  'Set SUPABASE_URL and SUPABASE_ANON_KEY in .env, then restart the dev server (npm run dev). ' +
  'For a static deploy, put the same two values in js/config.js.';
