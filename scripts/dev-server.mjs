#!/usr/bin/env node
// ============================================================================
// scripts/dev-server.mjs
//
// A static file server with one job beyond serving files: it injects the
// Supabase URL and anon key into index.html at request time, so neither value
// is committed to git.
//
// No dependencies. ES modules need a real http origin (not file://), which is
// the other reason this exists.
//
//   npm run dev          # http://localhost:5173
//   PORT=8080 npm run dev
// ============================================================================

import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const PORT = Number(process.env.PORT || 5173);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

// Minimal .env reader: KEY=VALUE, # comments, optional surrounding quotes.
async function readEnv() {
  const out = {};
  let raw = '';
  try {
    raw = await readFile(join(ROOT, '.env'), 'utf8');
  } catch {
    return out;
  }
  for (const line of raw.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq === -1) continue;
    const key = t.slice(0, eq).trim();
    let val = t.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

const env = await readEnv();

// Same shape as api/config.js, so dev and production have one code path: the
// page always fetches its config from /api/config.js.
const CONFIG_BODY = `window.__ENV__=${JSON.stringify({
  SUPABASE_URL: env.SUPABASE_URL || '',
  // The publishable/anon key is safe in the browser. It is not a secret: RLS is
  // what decides what a request may read or write. The service_role key is
  // deliberately not forwarded here, even if it is present in .env.
  SUPABASE_ANON_KEY: env.SUPABASE_ANON_KEY || '',
}).replace(/</g, '\\u003c')};`;

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let pathname = decodeURIComponent(url.pathname);
    if (pathname === '/') pathname = '/index.html';

    // Mirror Vercel's serverless route locally.
    if (pathname === '/api/config.js') {
      res
        .writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' })
        .end(CONFIG_BODY);
      return;
    }

    // Reject anything that escapes ROOT.
    const target = normalize(join(ROOT, pathname));
    if (!target.startsWith(ROOT + sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }

    const info = await stat(target).catch(() => null);
    if (!info || !info.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found: ' + pathname);
      return;
    }

    const body = await readFile(target);
    const type = TYPES[extname(target)] || 'application/octet-stream';

    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }).end(body);
  } catch (err) {
    console.error(err);
    res.writeHead(500, { 'content-type': 'text/plain' }).end('Server error');
  }
});

server.listen(PORT, () => {
  const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY'].filter((k) => !env[k]);
  console.log(`dev server: http://localhost:${PORT}`);
  if (missing.length) {
    console.log(`  note: ${missing.join(' and ')} not set in .env - the page will show a configuration message.`);
  }
});
