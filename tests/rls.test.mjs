#!/usr/bin/env node
// ============================================================================
// tests/rls.test.mjs
//
// End-to-end RLS check against a REAL Supabase project: two throwaway users, a
// real access token each, and the anon key only for the data operations.
//
//   npm run test:rls:remote
//
// Requires SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY in
// .env. The service key is used ONLY to create and delete the two test users;
// every read and write being tested goes through the anon client, which is all
// a browser ever has.
//
// The offline equivalent, which needs no project at all, is npm run test:rls.
// ============================================================================

import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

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
    /* ignore */
  }
  return out;
}

const env = { ...(await readEnvFile()), ...process.env };
const { SUPABASE_URL: url, SUPABASE_ANON_KEY: anonKey, SUPABASE_SERVICE_ROLE_KEY: serviceKey } = env;

if (!url || !anonKey || !serviceKey) {
  console.error('SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY must all be set in .env.');
  process.exit(1);
}

const payload = JSON.parse(await readFile('data/seed.json', 'utf8'));
const stamp = Date.now();
const password = 'rls-test-' + stamp;
const emailA = `rls-test-a-${stamp}@example.test`;
const emailB = `rls-test-b-${stamp}@example.test`;

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

let passed = 0;
let failed = 0;

function check(name, ok, detail) {
  if (ok) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name}${detail ? ` -- ${detail}` : ''}`);
  }
}

async function signInAs(email) {
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`sign-in failed for ${email}: ${error.message}`);
  return { client, user: data.user };
}

let userAId;
let userBId;

try {
  console.log('setup: creating two throwaway users');
  const a = await admin.auth.admin.createUser({ email: emailA, password, email_confirm: true });
  const b = await admin.auth.admin.createUser({ email: emailB, password, email_confirm: true });
  if (a.error) throw a.error;
  if (b.error) throw b.error;
  userAId = a.data.user.id;
  userBId = b.data.user.id;

  const A = await signInAs(emailA);
  const B = await signInAs(emailB);

  console.log('\nuser A: import');
  const { data: pullId, error: importError } = await A.client.rpc('import_garmin_pull', { payload });
  check('A can import a pull', !importError, importError?.message);
  check('import returns a pull id', typeof pullId === 'string');

  const { data: aPulls, error: aPullError } = await A.client.from('garmin_pulls').select('id, athlete');
  check('A sees exactly 1 pull', !aPullError && aPulls?.length === 1, `saw ${aPulls?.length}`);

  const { data: aActs } = await A.client.from('activities').select('id');
  check('A sees its own activities', (aActs?.length ?? 0) === payload.activities.length, `saw ${aActs?.length}`);

  console.log("\nuser B: cannot read user A's rows");
  for (const table of [
    'garmin_pulls',
    'activities',
    'sleep_records',
    'hrv_readings',
    'respiration_readings',
    'body_battery_days',
    'daily_stats',
    'intensity_weeks',
    'stress_weeks',
    'pull_missing_days',
    'pull_partial_days',
  ]) {
    const { data, error } = await B.client.from(table).select('*');
    check(`B reads 0 rows from ${table}`, !error && (data?.length ?? 0) === 0, error ? error.message : `saw ${data?.length}`);
  }

  console.log("\nuser B: cannot modify user A's rows");
  const { data: upd, error: updErr } = await B.client
    .from('garmin_pulls')
    .update({ athlete: 'pwned' })
    .eq('id', pullId)
    .select();
  check("B cannot update A's pull", !updErr && (upd?.length ?? 0) === 0, updErr?.message || `${upd?.length} rows`);

  const { data: del, error: delErr } = await B.client.from('garmin_pulls').delete().eq('id', pullId).select();
  check("B cannot delete A's pull", !delErr && (del?.length ?? 0) === 0, delErr?.message || `${del?.length} rows`);

  const { data: actUpd, error: actUpdErr } = await B.client
    .from('activities')
    .update({ km: 99 })
    .eq('pull_id', pullId)
    .select();
  check("B cannot update A's activities", !actUpdErr && (actUpd?.length ?? 0) === 0, actUpdErr?.message || `${actUpd?.length} rows`);

  console.log("\nuser B: cannot write a row pretending to be user A");
  const { error: spoofErr } = await B.client.from('garmin_pulls').insert({
    user_id: userAId,
    athlete: 'spoofed',
    pulled: '2026-12-09',
    window_start: '2026-11-12',
    window_end: '2026-12-09',
    weekly_target_km_low: 25,
    weekly_target_km_high: 30,
  });
  check('insert with user_id = A is rejected', Boolean(spoofErr), 'insert unexpectedly succeeded');

  const { error: attachErr } = await B.client.from('activities').insert({
    user_id: userBId,
    pull_id: pullId,
    date: '2026-12-09',
    type: 'running',
    km: 1,
    dur_s: 60,
  });
  check("B cannot attach an activity to A's pull", Boolean(attachErr), 'insert unexpectedly succeeded');

  console.log("\nuser A: data untouched");
  const { data: after } = await A.client.from('garmin_pulls').select('athlete');
  check("A's pull still reads 'Lucas'", after?.length === 1 && after[0].athlete === 'Lucas', JSON.stringify(after));

  const { data: kmCheck } = await A.client.from('activities').select('km').eq('km', 99);
  check("A's activities were not rewritten", (kmCheck?.length ?? 0) === 0, `${kmCheck?.length} rows with km = 99`);
} finally {
  console.log('\ncleanup: deleting the throwaway users');
  if (userAId) await admin.auth.admin.deleteUser(userAId);
  if (userBId) await admin.auth.admin.deleteUser(userBId);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
