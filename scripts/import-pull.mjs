#!/usr/bin/env node
// ============================================================================
// scripts/import-pull.mjs
//
// Loads a GARMIN_DATA JSON file into an account.
//
// It signs in as a normal user with the ANON key and calls import_garmin_pull,
// which is SECURITY INVOKER. That means this script has exactly the same
// permissions as the browser: it cannot write a row for anyone but the account
// it signed in as. No service_role key is involved anywhere.
//
//   node scripts/import-pull.mjs --email me@example.com --file data/seed.json
//
// The password is read from SEED_PASSWORD, or prompted for, so it need not end
// up in your shell history.
// ============================================================================

import { readFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { createClient } from '@supabase/supabase-js';

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function readEnvFile() {
  const out = {};
  try {
    const raw = await readFile('.env', 'utf8');
    for (const line of raw.split('\n')) {
      const t = line.trim();
      if (!t || t.startsWith('#')) continue;
      const eq = t.indexOf('=');
      if (eq === -1) continue;
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      out[t.slice(0, eq).trim()] = v;
    }
  } catch {
    /* no .env is fine if the vars come from the environment */
  }
  return out;
}

const env = { ...(await readEnvFile()), ...process.env };
const url = env.SUPABASE_URL;
const anonKey = env.SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  console.error('SUPABASE_URL and SUPABASE_ANON_KEY must be set in .env or the environment.');
  process.exit(1);
}

const email = arg('email', env.SEED_EMAIL);
const file = arg('file', 'data/seed.json');

if (!email) {
  console.error('Pass --email you@example.com (or set SEED_EMAIL).');
  process.exit(1);
}

let password = env.SEED_PASSWORD || arg('password', '');
if (!password) {
  const rl = createInterface({ input: stdin, output: stdout });
  password = await rl.question(`Password for ${email}: `);
  rl.close();
}

const payload = JSON.parse(await readFile(file, 'utf8'));

// The same anon key the browser gets. Nothing privileged here.
const supabase = createClient(url, anonKey);

const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
if (authError) {
  console.error('Sign-in failed:', authError.message);
  process.exit(1);
}

const { data: pullId, error } = await supabase.rpc('import_garmin_pull', { payload });
if (error) {
  console.error('Import failed:', error.message);
  process.exit(1);
}

console.log('Imported', file, 'as pull', pullId);
console.log('That pull is now the active one. Reload the dashboard.');
