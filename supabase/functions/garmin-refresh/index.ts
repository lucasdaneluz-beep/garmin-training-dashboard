// garmin-refresh: pulls the last 28 days from a self-hosted Taxuspt/garmin_mcp
// (streamable-http transport) and writes them through import_garmin_pull as the
// signed-in user. Secrets (GARMIN_MCP_URL, GARMIN_MCP_TOKEN) stay server-side.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

class GarminError extends Error {
  constructor(public code: string, msg: string) { super(msg); }
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

// ---- minimal MCP client (JSON-RPC over streamable HTTP) -------------------
async function mcpClient(url: string, token: string) {
  let sid: string | null = null;
  let id = 0;
  async function rpc(method: string, params: unknown, notify = false) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${token}`,
        ...(sid ? { 'mcp-session-id': sid } : {}),
      },
      body: JSON.stringify(notify ? { jsonrpc: '2.0', method, params } : { jsonrpc: '2.0', id: ++id, method, params }),
    });
    if (res.status === 401 || res.status === 403) throw new GarminError('mcp_auth', 'The Garmin MCP server rejected the bearer token.');
    if (!res.ok) throw new GarminError('mcp_unreachable', `Garmin MCP server answered ${res.status}.`);
    sid = res.headers.get('mcp-session-id') ?? sid;
    if (notify) { await res.body?.cancel(); return null; }
    const text = await res.text();
    const line = res.headers.get('content-type')?.includes('text/event-stream')
      ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).pop() ?? ''
      : text;
    const msg = JSON.parse(line);
    if (msg.error) throw new GarminError('mcp_error', msg.error.message ?? 'MCP error');
    return msg.result;
  }
  await rpc('initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'garmin-refresh', version: '1.0.0' },
  });
  await rpc('notifications/initialized', {}, true);
  return {
    async tool(name: string, args: Record<string, unknown>) {
      const r = await rpc('tools/call', { name, arguments: args });
      const t = r?.content?.find((c: { type: string }) => c.type === 'text')?.text;
      if (r?.isError) throw new GarminError('garmin_error', String(t ?? 'tool error'));
      try { return JSON.parse(t); } catch { throw new GarminError('garmin_error', String(t ?? 'unreadable tool result')); }
    },
  };
}

async function inBatches<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>) {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(fn))));
  return out;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed', message: 'Use POST.' }, 405);

  try {
    const mcpUrl = Deno.env.get('GARMIN_MCP_URL');
    const mcpToken = Deno.env.get('GARMIN_MCP_TOKEN');
    if (!mcpUrl || !mcpToken) return json({ error: 'not_configured', message: 'GARMIN_MCP_URL / GARMIN_MCP_TOKEN are not set on the function.' }, 500);

    // Act as the caller: their JWT runs every statement, so RLS still applies.
    const auth = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });

    let days = 28;
    let checkOnly = false;
    try {
      const b = await req.json();
      if (Number.isInteger(b?.days) && b.days >= 1 && b.days <= 56) days = b.days;
      checkOnly = b?.check === true;
    } catch { /* no body */ }

    // Cheap status call for the dashboard's expiry banner: no Garmin traffic.
    const tokenExpiresAt = Deno.env.get('GARMIN_MCP_TOKEN_EXPIRES_AT') ?? null;
    if (checkOnly) return json({ ok: true, token_expires_at: tokenExpiresAt });

    // Carry static profile fields forward from the current active pull.
    const { data: prev, error: prevErr } = await db.from('garmin_pulls').select('*').eq('is_active', true)
      .order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (prevErr) return json({ error: 'auth', message: prevErr.message }, 401);

    const end = new Date(); const start = new Date(end.getTime() - (days - 1) * 86400000);
    const dates = Array.from({ length: days }, (_, i) => iso(new Date(start.getTime() + i * 86400000)));

    const mcp = await mcpClient(mcpUrl, mcpToken);

    const acts = await mcp.tool('get_activities_by_date', { start_date: iso(start), end_date: iso(end), page_size: 200 });
    const activities = (acts.activities ?? [])
      .filter((a: { distance_meters?: number }) => (a.distance_meters ?? 0) > 0)
      .map((a: Record<string, number | string>) => ({
        date: String(a.start_time).slice(0, 10),
        type: /run/i.test(String(a.type)) ? 'running' : String(a.type),
        km: Math.round(Number(a.distance_meters) / 10) / 100,
        dur_s: Math.round(Number(a.duration_seconds)),
        hr: a.avg_hr_bpm == null ? null : Math.round(Number(a.avg_hr_bpm)),
        cal: a.calories == null ? null : Math.round(Number(a.calories)),
      }));

    const missingSleep: string[] = [], missingHrv: string[] = [];
    const sleepRows = await inBatches(dates, 7, async (date) => {
      try { return { date, s: await mcp.tool('get_sleep_summary', { date }) }; } catch { return { date, s: null }; }
    });
    const sleep = sleepRows.flatMap(({ date, s }) => {
      if (!s || !s.sleep_seconds) { missingSleep.push(date); return []; }
      return [{
        date, h: s.sleep_hours, score: s.sleep_score, deep: s.deep_sleep_percent, rem: s.rem_sleep_percent,
        awake_s: s.awake_seconds, rhr: s.resting_heart_rate_bpm,
        hrv: s.avg_overnight_hrv == null ? null : Math.round(s.avg_overnight_hrv), stress: s.avg_sleep_stress == null ? null : Math.round(s.avg_sleep_stress),
      }];
    });

    const hrvRows = await inBatches(dates, 7, async (date) => {
      try { return { date, h: await mcp.tool('get_hrv_data', { date }) }; } catch { return { date, h: null }; }
    });
    const hrv = hrvRows.flatMap(({ date, h }) => {
      if (!h || h.last_night_avg_hrv_ms == null) { missingHrv.push(date); return []; }
      return [{ date, n: h.last_night_avg_hrv_ms, w: h.weekly_avg_hrv_ms ?? null }];
    });

    if (!activities.length && !sleep.length && !hrv.length)
      throw new GarminError('empty', 'Garmin returned no data for this window. Its tokens may have expired.');

    const payload = {
      meta: {
        athlete: prev?.athlete ?? 'unknown', device: prev?.device ?? null,
        pulled: iso(end), window_start: iso(start), window_end: iso(end),
        weekly_target_km: [prev?.weekly_target_km_low ?? 0, prev?.weekly_target_km_high ?? 0],
        race_date: prev?.race_date ?? null, injuries: prev?.injuries ?? null,
        vo2max: prev ? { latest: prev.vo2max_latest, first: prev.vo2max_first, first_date: prev.vo2max_first_date, last_change_date: prev.vo2max_last_change_date, profile: prev.vo2max_profile } : undefined,
        race_predictions: prev ? { '5K': prev.race_prediction_5k, '10K': prev.race_prediction_10k, half_marathon: prev.race_prediction_half_marathon, marathon: prev.race_prediction_marathon } : undefined,
        hrv_status_latest: hrvRows.map((r) => r.h?.status).filter(Boolean).pop() ?? prev?.hrv_status_latest ?? null,
        first_activity_on_record: prev?.first_activity_on_record ?? null,
        unavailable: ['Respiration', 'Body Battery', 'Daily calories & steps', 'Weekly intensity & stress', 'Training Readiness', 'Training Status'],
        missing_days: { sleep: missingSleep, hrv_nightly: missingHrv },
      },
      activities, sleep, hrv,
    };

    const { data: pullId, error } = await db.rpc('import_garmin_pull', { payload });
    if (error) return json({ error: 'import_failed', message: error.message }, 400);
    return json({ ok: true, pull_id: pullId, token_expires_at: tokenExpiresAt, counts: { activities: activities.length, sleep: sleep.length, hrv: hrv.length } });
  } catch (e) {
    const err = e instanceof GarminError ? e : new GarminError('internal', e instanceof Error ? e.message : 'Unknown error');
    return json({ error: err.code, message: err.message }, err.code === 'mcp_auth' ? 502 : 500);
  }
});
