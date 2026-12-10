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
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function rpc(method: string, params: unknown, notify = false) {
    // The hosted gateway answers {"error":"rate_limited"} when called too fast
    // (observed 2026-12-10 after ~60 calls in 8 s). Back off and retry.
    for (let attempt = 1; ; attempt++) {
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
      sid = res.headers.get('mcp-session-id') ?? sid;
      const isSse = res.headers.get('content-type')?.includes('text/event-stream');
      if (notify && res.ok) { await res.body?.cancel(); return null; }
      const text = await res.text();
      if (!isSse && (res.status === 429 || /rate_limited/.test(text))) {
        if (attempt >= 5) throw new GarminError('rate_limited', 'The Garmin MCP server is rate limiting requests. Try again in a minute.');
        const wait = Number(res.headers.get('retry-after'));
        await sleep(Number.isFinite(wait) && wait > 0 ? Math.min(wait, 20) * 1000 : 3000 * attempt);
        continue;
      }
      if (!res.ok) throw new GarminError('mcp_unreachable', `Garmin MCP server answered ${res.status}.`);
      const line = isSse ? text.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).pop() ?? '' : text;
      const msg = JSON.parse(line);
      if (msg.error) throw new GarminError('mcp_error', msg.error.message ?? 'MCP error');
      return msg.result;
    }
  }
  await rpc('initialize', {
    protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'garmin-refresh', version: '1.0.0' },
  });
  await rpc('notifications/initialized', {}, true);
  return {
    async tool(name: string, args: Record<string, unknown>) {
      const r = await rpc('tools/call', { name, arguments: args });
      const texts: string[] = (r?.content ?? []).filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text);
      if (r?.isError) throw new GarminError('garmin_error', texts.join(' ') || 'tool error');
      // List-returning tools may come back as one JSON array, several blocks (one per item) or structuredContent.result.
      if (Array.isArray(r?.structuredContent?.result)) return r.structuredContent.result;
      try {
        const parsed = texts.map((t) => JSON.parse(t));
        return parsed.length === 1 ? parsed[0] : parsed;
      } catch { throw new GarminError('garmin_error', texts.join(' ').slice(0, 200) || 'unreadable tool result'); }
    },
  };
}

// Garmin values arrive as numbers, numeric strings or null. Anything else is null.
const num = (x: unknown): number | null => {
  if (x === null || x === undefined || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
};
const int = (x: unknown): number | null => {
  const n = num(x);
  return n === null ? null : Math.round(n);
};
const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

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

    // One gateway request per chunk, not per day: 28 per-day calls for each of
    // sleep and HRV tripped the gateway's rate limit. A chunk whose range call
    // fails is retried night by night with a pause between calls.
    const warnings: string[] = [];
    const chunksOf = (size: number) => chunk(dates, size);

    async function ranged<T>(
      name: string, size: number, rangeTool: string, pickRange: (r: unknown) => T[],
      dayTool?: { tool: string; pick: (r: unknown, date: string) => T[] },
    ): Promise<T[]> {
      const rows: T[] = [];
      let anyOk = false;
      for (const c of chunksOf(size)) {
        try {
          rows.push(...pickRange(await mcp.tool(rangeTool, { start_date: c[0], end_date: c[c.length - 1] })));
          anyOk = true;
        } catch (e) {
          if (e instanceof GarminError && (e.code === 'mcp_auth' || e.code === 'rate_limited')) throw e;
          if (!dayTool) continue;
          for (const date of c) {
            try { rows.push(...dayTool.pick(await mcp.tool(dayTool.tool, { date }), date)); anyOk = true; } catch { /* missing day */ }
            await new Promise((r) => setTimeout(r, 400));
          }
        }
      }
      if (!anyOk) warnings.push(name);
      return rows;
    }

    // get_sleep_summary_range: nights[] with the same fields as get_sleep_summary. Max 90 nights; empty nights skipped.
    const sleepRow = (s: Record<string, unknown>, date: string) =>
      !s || !num(s.sleep_seconds) ? [] : [{
        date, h: num(s.sleep_hours), score: int(s.sleep_score), deep: num(s.deep_sleep_percent), rem: num(s.rem_sleep_percent),
        awake_s: int(s.awake_seconds), rhr: int(s.resting_heart_rate_bpm), hrv: int(s.avg_overnight_hrv), stress: int(s.avg_sleep_stress),
      }];
    const sleep = await ranged('Sleep', 7, 'get_sleep_summary_range',
      (r) => (((r as { nights?: unknown[] })?.nights ?? []) as Record<string, unknown>[]).flatMap((n) => (typeof n.date === 'string' ? sleepRow(n, n.date) : [])),
      { tool: 'get_sleep_summary', pick: (r, date) => sleepRow(r as Record<string, unknown>, date) });
    // Stage timeline for the latest nights. get_sleep_data (raw Garmin, ~50 KB a night, checked 2026-12-10):
    // sleepLevels[] of {startGMT 'YYYY-MM-DDTHH:MM:SS.0', endGMT, activityLevel 0 deep | 1 light | 2 REM | 3 awake}, contiguous,
    // plus dailySleepDTO.sleepStartTimestampGMT/sleepEndTimestampGMT (epoch ms). Only the newest nights are fetched to stay
    // inside the gateway rate limit; a failure leaves that night without a timeline and is reported in `warnings`.
    const toMs = (v: unknown) => { const t = Date.parse(String(v).replace(/\.\d+$/, '') + 'Z'); return Number.isFinite(t) ? t : null; };
    let stageFail = false;
    for (const row of [...sleep].sort((a, b) => a.date.localeCompare(b.date)).slice(-7)) {
      try {
        const d = await mcp.tool('get_sleep_data', { date: row.date }) as { sleepLevels?: Record<string, unknown>[]; dailySleepDTO?: Record<string, unknown> };
        const segs = (d.sleepLevels ?? []).flatMap((l) => {
          const s0 = toMs(l.startGMT), e0 = toMs(l.endGMT), lv = num(l.activityLevel);
          return s0 === null || e0 === null || lv === null || ![0, 1, 2, 3].includes(lv) || e0 <= s0 ? [] : [{ s0, e0, lv }];
        });
        if (!segs.length) continue;
        const t0 = num(d.dailySleepDTO?.sleepStartTimestampGMT) ?? segs[0].s0;
        const t1 = num(d.dailySleepDTO?.sleepEndTimestampGMT) ?? segs[segs.length - 1].e0;
        (row as Record<string, unknown>).stages = {
          start: new Date(t0).toISOString(), end: new Date(t1).toISOString(),
          segs: segs.map((g) => [Math.round((g.s0 - t0) / 1000), Math.round((g.e0 - g.s0) / 1000), g.lv]),
        };
      } catch (e) {
        if (e instanceof GarminError && (e.code === 'mcp_auth' || e.code === 'rate_limited')) throw e;
        stageFail = true;
      }
      await new Promise((r) => setTimeout(r, 400));
    }
    if (stageFail) warnings.push('Sleep stage timeline');
    const sleepDays = new Set(sleep.map((r) => r.date));
    const missingSleep = dates.filter((d) => !sleepDays.has(d));

    // get_hrv_trend: trend[] of {date, last_night_avg_hrv_ms, weekly_avg_hrv_ms, status}. Max 30 days a call.
    const hrvStatus: Record<string, string> = {};
    const hrvRow = (h: Record<string, unknown>, date: string) => {
      if (!h || num(h.last_night_avg_hrv_ms) === null) return [];
      if (typeof h.status === 'string') hrvStatus[date] = h.status;
      return [{ date, n: int(h.last_night_avg_hrv_ms), w: int(h.weekly_avg_hrv_ms) }];
    };
    const hrv = await ranged('HRV', 14, 'get_hrv_trend',
      (r) => (((r as { trend?: unknown[] })?.trend ?? []) as Record<string, unknown>[]).flatMap((h) => (typeof h.date === 'string' ? hrvRow(h, h.date) : [])),
      { tool: 'get_hrv_data', pick: (r, date) => hrvRow(r as Record<string, unknown>, date) });
    const hrvDays = new Set(hrv.map((r) => r.date));
    const missingHrv = dates.filter((d) => !hrvDays.has(d));

    // ---- Body Battery, steps/calories and respiration -----------------------
    // Shapes below were checked on 2026-12-10 against live responses from the
    // hosted Garmin MCP (a garmin_mcp / python-garminconnect based server; its
    // exact version is not exposed, so nothing here is pinned to one). Every field is read defensively: a missing field becomes
    // null and the row is skipped, never thrown on. A section whose requests
    // all fail is reported in `warnings` instead of silently showing as empty.
    // get_stats_range: days[] of {date, total_calories, active_calories, steps, has_data, is_partial}; max 28 days a call.
    const stats = await ranged('Steps and calories', 28, 'get_stats_range', (r) =>
      (((r as { days?: unknown[] })?.days ?? []) as Record<string, unknown>[]).flatMap((d) => {
        const tot = int(d.total_calories), steps = int(d.steps);
        if (d.has_data === false || typeof d.date !== 'string' || (tot === null && steps === null)) return [];
        return [{ date: d.date, tot, act: int(d.active_calories), steps, p: d.is_partial === true }];
      }));

    // get_daily_steps: array of {calendarDate, totalSteps, totalDistance, stepGoal}; Garmin's step goal adapts day to day.
    const goals: Record<string, number> = {};
    await ranged('Step goal', 28, 'get_daily_steps', (r) => {
      for (const d of (Array.isArray(r) ? r : []) as Record<string, unknown>[]) {
        const g = int(d.stepGoal);
        if (typeof d.calendarDate === 'string' && g !== null && g > 0) goals[d.calendarDate] = g;
      }
      return [];
    });
    for (const r of stats as Record<string, unknown>[]) if (goals[String(r.date)]) r.goal = goals[String(r.date)];

    // get_body_battery: array of {date, charged, drained, events[]}. The per-call range limit is not documented, so ask in 14-day chunks.
    const bb = await ranged('Body Battery', 14, 'get_body_battery', (r) =>
      (Array.isArray(r) ? (r as Record<string, unknown>[]) : []).flatMap((d) => {
        const c = int(d.charged), dr = int(d.drained);
        if (typeof d.date !== 'string' || (c === null && dr === null)) return [];
        return [{ date: d.date, c, d: dr }];
      }));

    // get_respiration_trend: trend[] of {date, avg_sleep_breaths_per_min, ...}; max 30 days a call; empty days are skipped.
    const resp = await ranged('Respiration', 28, 'get_respiration_trend', (r) =>
      (((r as { trend?: unknown[] })?.trend ?? []) as Record<string, unknown>[]).flatMap((d) => {
        const sv = num(d.avg_sleep_breaths_per_min);
        return typeof d.date !== 'string' || sv === null ? [] : [{ date: d.date, s: sv }];
      }));
    // One call that returns several weeks ending at end_date (not a date range), so it gets its own small helper.
    // The tools may return a week or two beyond the request and an unfilled week (no moderate/vigorous fields).
    const weeks = Math.ceil(days / 7) + 2;
    async function weekly<T>(name: string, tool: string, pick: (r: unknown) => T[]): Promise<T[]> {
      try {
        return pick(await mcp.tool(tool, { end_date: dates[dates.length - 1], weeks }));
      } catch (e) {
        if (e instanceof GarminError && (e.code === 'mcp_auth' || e.code === 'rate_limited')) throw e;
        warnings.push(name);
        return [];
      }
    }

    // get_weekly_intensity_minutes: weekly_data[] of {week_start, moderate_minutes, vigorous_minutes, total_minutes, weekly_goal}.
    // total_minutes already counts each vigorous minute twice, as Garmin does.
    const intensityWeeks = await weekly('Intensity minutes', 'get_weekly_intensity_minutes', (r) =>
      (((r as { weekly_data?: unknown[] })?.weekly_data ?? []) as Record<string, unknown>[]).flatMap((w) => {
        const total = int(w.total_minutes), mod = int(w.moderate_minutes), vig = int(w.vigorous_minutes);
        // An unfilled week (before the account existed) has total 0 and no moderate/vigorous fields: skip it.
        if (typeof w.week_start !== 'string' || total === null || (total === 0 && mod === null && vig === null)) return [];
        return [{ week_start: w.week_start, mod, vig, total }];
      }));

    // get_weekly_stress: weekly_data[] of {week_start, stress_value}.
    const stressWeeks = await weekly('Weekly stress', 'get_weekly_stress', (r) =>
      (((r as { weekly_data?: unknown[] })?.weekly_data ?? []) as Record<string, unknown>[]).flatMap((w) => {
        const v = int(w.stress_value);
        return typeof w.week_start !== 'string' || v === null ? [] : [{ week_start: w.week_start, v }];
      }));

    const respDays = new Set(resp.map((r) => r.date));
    const missingResp = dates.filter((d) => !respDays.has(d));
    const partialDays = stats.filter((r) => r.p).map((r) => r.date);

    if (!activities.length && !sleep.length && !hrv.length && !stats.length && !bb.length)
      throw new GarminError('empty', 'Garmin returned no data for this window. Its tokens may have expired.');

    const payload = {
      meta: {
        athlete: prev?.athlete ?? 'unknown', device: prev?.device ?? null,
        pulled: iso(end), window_start: iso(start), window_end: iso(end),
        weekly_target_km: [prev?.weekly_target_km_low ?? 0, prev?.weekly_target_km_high ?? 0],
        race_date: prev?.race_date ?? null, injuries: prev?.injuries ?? null,
        vo2max: prev ? { latest: prev.vo2max_latest, first: prev.vo2max_first, first_date: prev.vo2max_first_date, last_change_date: prev.vo2max_last_change_date, profile: prev.vo2max_profile } : undefined,
        race_predictions: prev ? { '5K': prev.race_prediction_5k, '10K': prev.race_prediction_10k, half_marathon: prev.race_prediction_half_marathon, marathon: prev.race_prediction_marathon } : undefined,
        hrv_status_latest: hrvStatus[[...hrvDays].sort().pop() ?? ''] ?? prev?.hrv_status_latest ?? null,
        first_activity_on_record: prev?.first_activity_on_record ?? null,
        unavailable: ['Training Readiness', 'Training Status'],
        missing_days: { sleep: missingSleep, hrv_nightly: missingHrv, respiration: missingResp },
        partial_days: partialDays,
      },
      activities, sleep, hrv, resp, bb, stats, intensity_weeks: intensityWeeks, stress_weeks: stressWeeks,
    };

    const { data: pullId, error } = await db.rpc('import_garmin_pull', { payload });
    if (error) return json({ error: 'import_failed', message: error.message }, 400);
    return json({ ok: true, pull_id: pullId, token_expires_at: tokenExpiresAt, counts: { activities: activities.length, sleep: sleep.length, hrv: hrv.length, body_battery: bb.length, stats: stats.length, respiration: resp.length, intensity_weeks: intensityWeeks.length, stress_weeks: stressWeeks.length }, warnings });
  } catch (e) {
    const err = e instanceof GarminError ? e : new GarminError('internal', e instanceof Error ? e.message : 'Unknown error');
    return json({ error: err.code, message: err.message }, err.code === 'mcp_auth' ? 502 : 500);
  }
});
