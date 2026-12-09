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
// Values arrive from /api/config.js, which is a Vercel serverless function in
// production and an equivalent route in scripts/dev-server.mjs locally. That
// indirection is the only way a static page can read the host's environment
// variables; on Vercel, project env vars are not visible to HTML.
//
// If you host somewhere with no serverless function at all (a plain static
// bucket), set the two literals below and leave the env read as the fallback.
// ============================================================================

const env = globalThis.__ENV__ || {};

const FALLBACK_URL = '';
const FALLBACK_ANON_KEY = '';

export const SUPABASE_URL = env.SUPABASE_URL || FALLBACK_URL;
export const SUPABASE_ANON_KEY = env.SUPABASE_ANON_KEY || FALLBACK_ANON_KEY;

export const isConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

export const CONFIG_HELP =
  'Set SUPABASE_URL and SUPABASE_ANON_KEY in .env, then restart the dev server (npm run dev). ' +
  'For a static deploy, put the same two values in js/config.js.';
