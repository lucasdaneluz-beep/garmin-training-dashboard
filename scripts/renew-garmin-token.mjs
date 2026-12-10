#!/usr/bin/env node
// Renews the Garmin MCP access token the garmin-refresh edge function uses.
//
//   node scripts/renew-garmin-token.mjs [--project-ref <ref>] [--url <mcp url>]
//
// What it does: registers an OAuth client at the MCP gateway, opens the sign-in
// page in your browser (you type your Garmin login there; this script never
// sees it), catches the redirect on 127.0.0.1, swaps the code for a token,
// proves the token works, then stores it as Supabase function secrets through
// the Supabase CLI (must already be logged in: `supabase login`).
// The token never touches disk or the terminal.
import http from 'node:http';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d; };
const REF = arg('project-ref', process.env.SUPABASE_PROJECT_REF || 'mebdnzbciszhggdnlrxm');
const MCP_URL = arg('url', 'https://missingmcp.com/garmin/mcp');
const BASE = MCP_URL.replace(/\/mcp$/, '');
const PORT = 8765, REDIR = `http://127.0.0.1:${PORT}/callback`;
const die = (m) => { console.error('\n✗ ' + m); process.exit(1); };

const reg = await fetch(BASE + '/oauth/register', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ client_name: 'garmin-training-dashboard', redirect_uris: [REDIR],
    grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'client_secret_post' }),
}).then((r) => r.json()).catch((e) => die('Could not reach the gateway: ' + e.message));
if (!reg.client_id) die('Client registration failed.');

const verifier = crypto.randomBytes(32).toString('base64url');
const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
const state = crypto.randomBytes(8).toString('hex');
const authUrl = BASE + '/oauth/authorize?' + new URLSearchParams({
  response_type: 'code', client_id: reg.client_id, redirect_uri: REDIR, code_challenge: challenge,
  code_challenge_method: 'S256', state, resource: MCP_URL });

const code = await new Promise((resolve) => {
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname !== '/callback') return res.end('');
    const ok = u.searchParams.get('state') === state && u.searchParams.get('code');
    res.end(ok ? 'Connected. You can close this tab.' : 'Sign-in failed.');
    if (ok) { srv.close(); resolve(u.searchParams.get('code')); } else die('Sign-in was cancelled or failed.');
  }).listen(PORT, '127.0.0.1', () => {
    console.log('Opening the Garmin sign-in page. If nothing opens, visit:\n' + authUrl + '\n');
    spawnSync(process.platform === 'darwin' ? 'open' : 'xdg-open', [authUrl], { stdio: 'ignore' });
  });
  srv.on('error', (e) => die('Port ' + PORT + ' is busy: ' + e.message));
  setTimeout(() => die('Timed out after 5 minutes waiting for sign-in.'), 300000).unref();
});

const tok = await fetch(BASE + '/oauth/token', {
  method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIR,
    client_id: reg.client_id, client_secret: reg.client_secret || '', code_verifier: verifier }),
}).then((r) => r.json());
if (!tok.access_token) die('Token exchange failed: ' + (tok.error || 'unknown error'));
const expiresAt = new Date(Date.now() + (tok.expires_in || 7776000) * 1000).toISOString();

// Prove the token works before replacing the one in use.
const probe = await fetch(MCP_URL, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', Authorization: 'Bearer ' + tok.access_token },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'renew', version: '1' } } }),
});
if (!probe.ok) die('The new token was rejected by the MCP server (' + probe.status + '). Nothing was changed.');

// Secrets go over stdin as an env file, so they never appear in argv or on disk.
const env = `GARMIN_MCP_URL=${MCP_URL}\nGARMIN_MCP_TOKEN=${tok.access_token}\nGARMIN_MCP_TOKEN_EXPIRES_AT=${expiresAt}\n`;
const r = spawnSync('supabase', ['secrets', 'set', '--env-file', '/dev/stdin', '--project-ref', REF], { input: env, encoding: 'utf8' });
if (r.status !== 0) die('supabase secrets set failed. Is the CLI logged in (supabase login)?\n' + (r.stderr || r.error || ''));

console.log(`✓ New token stored on project ${REF}. Expires ${expiresAt.slice(0, 10)}. Nothing to redeploy.`);
