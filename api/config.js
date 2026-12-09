// ============================================================================
// api/config.js - Vercel serverless function, served at /api/config.js
//
// Exists because a static HTML page cannot read Vercel environment variables.
// The page loads this before the app module, and it hands back the two public
// values as a tiny script.
//
// Only these two variables are ever returned. SUPABASE_SERVICE_ROLE_KEY is
// deliberately not read here: it bypasses RLS, and this response is public.
//
// Locally, scripts/dev-server.mjs serves the same route from .env, so there is
// one code path in dev and in production.
// ============================================================================

export default function handler(req, res) {
  const payload = {
    SUPABASE_URL: process.env.SUPABASE_URL || '',
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY || '',
  };

  // Escaping < stops a value containing </script> from breaking out of the tag.
  const body = `window.__ENV__=${JSON.stringify(payload).replace(/</g, '\\u003c')};`;

  res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(body);
}
