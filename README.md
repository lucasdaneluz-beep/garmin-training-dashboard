# Garmin training and recovery dashboard

A single-page running dashboard built from Garmin Connect data, now backed by
Supabase Postgres with Row Level Security on every table that holds user data.

The page itself — eight trend charts, sixteen headline metric cards with bullet
gauges, a week selector, table view and dark mode — is the original
`Garmin training.html`, split into modules and re-pointed at the database. The
rendering code is not a rewrite: it is the original functions, moved. The
rendered text of the port and the original agree line for line (394 lines, zero
differences — see [Verification](#verification)).

---

## Quick start

```bash
# 1. Create a Supabase project, then apply the migrations, in order:
#    Supabase dashboard > SQL Editor, or `supabase db push` if you use the CLI.
supabase/migrations/0001_schema.sql
supabase/migrations/0002_rls.sql
supabase/migrations/0003_functions.sql

# 2. Create your user
#    Supabase dashboard > Authentication > Users > Add user (email + password).

# 3. Configure and run
cp .env.example .env          # fill SUPABASE_URL and SUPABASE_ANON_KEY
npm install
npm run dev                   # http://localhost:5173
```

Sign in, click **Refresh data**, paste in a `GARMIN_DATA` block, and the pull is
written to your account and rendered. No block to hand? `data/seed.json` holds the
one the original page shipped with:

```bash
npm run import -- --email you@example.com --file data/seed.json
```

---

## The sign-in screen is asking for an email and password

It lives at `/login.html`. Those are **not** a Vercel setting, and there is
nothing to "turn on". They are a user in **Supabase Auth**:

1. Supabase dashboard → **Authentication** → **Users** → **Add user** →
   *Create new user*.
2. Type your email and a password. Tick **Auto Confirm User** (otherwise Supabase
   emails a confirmation link and sign-in fails until you click it).
3. Use exactly that pair on the deployed page.

The page has one account, but authentication is real: the session carries a real
JWT, and every row in the database is scoped to that user's `auth.uid()` by RLS.

If the deployed page instead shows a **Vercel** login screen (Vercel's own
branding, no dark dashboard behind it), that is your project's *Deployment
Protection*, not this app. Turn it off under
Vercel → Project → Settings → Deployment Protection.

---

## Deploying to Vercel

Live: **https://garmin-training-dashboard-bice.vercel.app**
Project: `lucasdaneluz-beeps-projects/garmin-training-dashboard`
Supabase: ref `mebdnzbciszhggdnlrxm`, West Europe (London) `eu-west-2`

Three things have to be true, and the third is the one that bites.

**1. Environment variables.** Vercel → Project → Settings → Environment
Variables, add for *Production, Preview and Development*:

| Name | Value |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | the **anon / publishable** key |

Never add `SUPABASE_SERVICE_ROLE_KEY` there. It bypasses RLS, and a deployment is
public.

**2. Redeploy after adding them.** Vercel bakes environment variables in at build
time; changing them does not update an existing deployment.

**3. How those variables reach the page.** A static HTML file cannot read Vercel
env vars — there is no server to ask. So `index.html` loads `/api/config.js`
before the app, and `api/config.js` is a tiny serverless function that returns
those two values. Locally, `scripts/dev-server.mjs` serves the same route from
`.env`, so development and production take one path, not two.

If the page shows **"Not configured"**, that function is missing, the env vars
are unset, or you have not redeployed since setting them. Open
`https://<your-deployment>/api/config.js` and look: it should say
`window.__ENV__={"SUPABASE_URL":"https://…","SUPABASE_ANON_KEY":"eyJ…"};` with
both values filled in.

`.vercelignore` deliberately keeps `data/`, `tests/`, `supabase/` and `scripts/`
out of the deployment: `data/seed.json` is your real HRV, resting heart rate and
sleep data as plain JSON, and a public deployment would serve it to anyone.

---

## Folder layout

```
garmin-training-dashboard/
├── index.html                  the dashboard page (no sign-in UI)
├── login.html                  the sign-in page; hands off to index.html
├── api/
│   └── config.js               Vercel function: env vars -> window.__ENV__
├── css/
│   ├── tokens.css              reset + design tokens (light/dark)
│   └── app.css                 components, extracted verbatim from the original
├── js/
│   ├── app.js                  dashboard boot, load, render, chrome
│   ├── login.js                sign-in page: adopt the return, then redirect
│   ├── api.js                  the only module that talks to the database
│   ├── auth.js                 sign in / out / session / OAuth return
│   ├── supabase.js             one client, anon key only
│   ├── config.js               where the URL and anon key come from
│   ├── data-shape.js           rows -> the GARMIN_DATA shape the views expect
│   ├── windows.js              date windows and derived figures (pure)
│   ├── format.js               r1/r2/mean/sd/date helpers (pure)
│   ├── gauge.js                bullet gauge
│   ├── charts.js               hand-rolled SVG chart engine
│   ├── charts-data.js          the eight chart specs + their copy
│   ├── tiles.js                the sixteen metric cards
│   ├── verdict.js              the summary block
│   └── nav.js                  header, footer, week selector
├── data/
│   └── seed.json               the original GARMIN_DATA, verbatim
├── supabase/
│   └── migrations/
│       ├── 0001_schema.sql     tables, constraints, indexes
│       ├── 0002_rls.sql        RLS + 44 policies + grants
│       └── 0003_functions.sql  import_garmin_pull() (the only server code)
├── scripts/
│   ├── dev-server.mjs          static server, serves /api/config.js from .env
│   └── import-pull.mjs         loads a JSON file as a signed-in user
└── tests/
    ├── local-verify.sh         throwaway Postgres, migrations, RLS assertions
    ├── sql/00_local_stubs.sql  auth.uid() + roles, for local Postgres only
    ├── sql/10_rls_assertions.sql  the A/B tests
    ├── rls.test.mjs            same A/B tests against a real Supabase project
    ├── shape.test.mjs          row -> GARMIN_DATA round-trip
    └── preview.html            renders seed.json with no backend, for UI work
```

### Two pages, one session

`login.html` and `index.html` are separate documents, so a sign-in card is never
sitting above your data.

- `/login.html` gets a session, then calls `location.replace('./')`. It also
  adopts the return from Google, because that is the page Google is sent back to.
- `/` checks for a session and calls `location.replace('./login.html')` if there
  is none, so there is no route that renders an empty dashboard.
- Signing out replaces the page with `/login.html`.

Both use the same `js/auth.js` and the same client, so there is no second copy of
the auth logic.

The HTML, styles, scripts and schema are all separate files. `tests/preview.html`
renders the dashboard from `data/seed.json` with no database, which is the fast
loop for changing the UI.

---

## Database schema

One row in `garmin_pulls` per import; every other table is a child of it, keyed
by `pull_id` **and** `user_id`.

| Table | Source key in `GARMIN_DATA` | Columns |
|---|---|---|
| `garmin_pulls` | `meta` | `athlete`, `device`, `pulled`, window dates, weekly target low/high, `race_date`, `injuries`, six `vo2max_*`, four `race_prediction_*`, `hrv_status_latest`, `first_activity_on_record`, `unavailable[]`, `is_active` |
| `activities` | `activities[]` | `date`, `type`, `km`, `dur_s`, `hr`, `cal` |
| `sleep_records` | `sleep[]` | `date`, `hours`, `score`, `deep_pct`, `rem_pct`, `awake_s`, `resting_hr`, `hrv_ms`, `stress` |
| `hrv_readings` | `hrv[]` | `date`, `nightly_ms`, `weekly_avg_ms` |
| `respiration_readings` | `resp[]` | `date`, `breaths_per_min` |
| `body_battery_days` | `bb[]` | `date`, `charged`, `drained` |
| `daily_stats` | `stats[]` | `date`, `total_kcal`, `active_kcal`, `steps`, `is_partial` |
| `intensity_weeks` | `intensity_weeks[]` | `week_start`, `moderate_min`, `vigorous_min`, `total` |
| `stress_weeks` | `stress_weeks[]` | `week_start`, `value` |
| `pull_missing_days` | `meta.missing_days` | `metric`, `date` |
| `pull_partial_days` | `meta.partial_days` | `date` |

Every column maps to a key that exists in the source object. Where a column
exists in the source but nothing on the page reads it, the column comment says
so — `meta.race_date`, `meta.vo2max.profile`, `meta.race_predictions.marathon`,
`meta.first_activity_on_record`, `meta.unavailable`, `stress_weeks`,
`activities.hr`, `activities.cal`, `sleep_records.hrv_ms`.

Notes on the schema:

- **One active pull per user**, enforced by a partial unique index on
  `is_active`. A new import deactivates the old one in the same transaction.
- **`km` is `numeric(8,4)`.** The source has four-decimal distances (`8.4289`).
  `numeric(6,3)` would round them to `8.429` on import; there is an assertion
  for this.
- **Composite foreign keys.** Children reference `garmin_pulls (id, user_id)`,
  not just `id`. A row therefore *cannot* point at another user's pull, whatever
  the policies say.

---

## Row Level Security

RLS is enabled on all 11 tables. Each one carries four policies, named
`<table>_<verb>_own`:

| Policy | Verb | Predicate |
|---|---|---|
| `garmin_pulls_select_own` | SELECT | `user_id = auth.uid()` |
| `garmin_pulls_insert_own` | INSERT | `WITH CHECK user_id = auth.uid()` |
| `garmin_pulls_update_own` | UPDATE | `USING` and `WITH CHECK user_id = auth.uid()` |
| `garmin_pulls_delete_own` | DELETE | `user_id = auth.uid()` |
| `<child>_select_own` | SELECT | `user_id = auth.uid()` **and** the parent pull is also owned by `auth.uid()` |
| `<child>_insert_own` | INSERT | same, as `WITH CHECK` |
| `<child>_update_own` | UPDATE | same, `USING` and `WITH CHECK` |
| `<child>_delete_own` | DELETE | same |

Where `<child>` is each of `activities`, `sleep_records`, `hrv_readings`,
`respiration_readings`, `body_battery_days`, `daily_stats`, `intensity_weeks`,
`stress_weeks`, `pull_missing_days`, `pull_partial_days`. That is 4 × 11 = 44
policies.

Details that matter:

- Every policy is `TO authenticated`. `anon` has no table privileges at all, so
  an unauthenticated request is refused before any predicate runs.
- `auth.uid()` is written as `(select auth.uid())` so Postgres evaluates it once
  per statement rather than once per row.
- The child `EXISTS` clause is redundant on top of the composite foreign key. It
  is kept deliberately: RLS is the thing being audited, so it should stand on
  its own.
- No `SECURITY DEFINER` helper is used anywhere, so nothing silently bypasses RLS.
- Verified structurally: all 11 tables report `relrowsecurity = true` with
  exactly 4 policies each, and no table is missing a verb.

### Two layers, on purpose

| Attack | Stopped by |
|---|---|
| `select` another user's rows | `*_select_own` |
| `update` / `delete` another user's rows | `*_update_own`, `*_delete_own` |
| `insert` a row with someone else's `user_id` | `*_insert_own` (`WITH CHECK`) |
| point a child row at someone else's `pull_id` | RLS **and** the composite FK |

The last row is the interesting one: even with RLS bypassed entirely, the
foreign key still refuses, because `(pull_id, user_id)` has no matching parent.

---

## Server / API code

**There is no application server, and none is needed.** Supabase's PostgREST
endpoint is the API; the front end calls it directly. In practice:

| Concern | Where it lives |
|---|---|
| Reads | `js/api.js` — `supabase.from(table).select(...).eq('pull_id', id)` |
| Writes | `js/api.js` — `supabase.rpc('import_garmin_pull', { payload })` |
| Atomic import | `supabase/migrations/0003_functions.sql` |

**Parameterised, never interpolated.** supabase-js sends filters as bound
PostgREST parameters and the RPC argument as a `jsonb` parameter. No SQL is built
by string concatenation anywhere in this repo, so there is no injection seam.

**No service key on the client.** The browser only ever holds the publishable
("anon") key, which is *designed* to be public — it identifies the project and
authorises nothing. What a request may read or write is decided by the RLS
policies. `js/config.js` has a comment saying exactly this, because it is the
single most common way to undo everything above.

`api/config.js` returns exactly two values — `SUPABASE_URL` and
`SUPABASE_ANON_KEY` — from the host's environment. Locally, `scripts/dev-server.mjs`
serves the identical route from `.env`. Neither ever forwards
`SUPABASE_SERVICE_ROLE_KEY`, even when it is present.

The one privileged key in the repo appears only in `tests/rls.test.mjs`, whose
sole job is creating and deleting two throwaway users. It runs on your machine
and is never served to a browser.

`import_garmin_pull(payload jsonb)` is `SECURITY INVOKER`, not `DEFINER`. It runs
with the caller's own token, so every insert inside it is still filtered by RLS
and it cannot write a row for anyone else. Being a function body, it is also a
single transaction: a failure part-way through leaves no half-imported pull.

---

## Testing the RLS policies

### Offline, no project needed

```bash
npm run test:rls
```

Starts a throwaway Postgres in a temp directory, applies all three migrations,
imports the real seed data as user A, then attacks it as user B. The cluster is
destroyed on exit.

### Against your project

```bash
npm run test:rls:remote
```

Creates two throwaway users with the service key, signs each in with the anon
key, runs the same checks, and deletes both users. Every operation under test
goes through the anon client — the same thing a browser has.

### The example you asked for: A cannot read or modify B's rows

As user A, import a pull. Then, as user B:

```sql
-- B reading A's rows: 0 rows, in every table
select count(*) from public.garmin_pulls;      --> 0
select count(*) from public.activities;        --> 0
select count(*) from public.sleep_records;     --> 0

-- B modifying A's rows: 0 rows affected
update public.garmin_pulls set athlete = 'pwned';   --> UPDATE 0
update public.activities   set km = 99;             --> UPDATE 0
delete from public.garmin_pulls;                    --> DELETE 0
delete from public.activities;                      --> DELETE 0

-- B inserting a row that claims to be A's
insert into public.garmin_pulls (user_id, athlete, pulled, window_start, window_end,
                                 weekly_target_km_low, weekly_target_km_high)
values ('<user A uuid>', 'spoofed', current_date, current_date, current_date, 0, 0);
--> ERROR: new row violates row-level security policy
```

And to prove B's attempts changed nothing, switch back to A:

```sql
select count(*) from public.garmin_pulls where athlete <> 'Lucas';  --> 0
select count(*) from public.activities   where km = 99;             --> 0
```

The scripted version asserts all of the above, plus the composite-FK guard with
RLS bypassed and that `anon` is refused outright. Actual output:

```
NOTICE:  A sees all 11 tables, row counts match the seed
NOTICE:  km precision preserved (max 10.1683)
NOTICE:  B can read 0 rows from all 11 tables
UPDATE 0
UPDATE 0
DELETE 0
DELETE 0
NOTICE:  rejected by RLS WITH CHECK (SQLSTATE 42501)
NOTICE:  rejected by FK (pull_id, user_id) -> garmin_pulls (SQLSTATE 23503)
NOTICE:  A still sees 1 pull and 18 unmodified activities
NOTICE:  anon denied before RLS is even consulted (SQLSTATE 42501)
ALL RLS ASSERTIONS PASSED
```

### The tests are not vacuous

Replacing one policy with `using (true)` makes the suite fail with:

```
ERROR:  LEAK: B can read 18 row(s) of activities
```

So the assertions genuinely detect a broken policy rather than passing by
construction.

---

## Verification

| Check | How | Result |
|---|---|---|
| Migrations apply on clean Postgres | `npm run test:rls` | pass |
| 44 policies, 4 per table, on 11 tables | `pg_policies` / `pg_class` query | pass |
| Cross-tenant read blocked | A/B assertions | pass |
| Cross-tenant update/delete blocked | A/B assertions | pass |
| Cross-tenant insert blocked | A/B assertions | pass |
| Composite FK blocks cross-tenant attach with RLS off | A/B assertions | pass |
| `anon` has no privileges | A/B assertions | pass |
| Numeric precision preserved (`8.4289` stays `8.4289`) | A/B assertion | pass |
| Seed → rows → `GARMIN_DATA` is identity | `npm run test:shape` | pass |
| Rendered text matches the original page | both pages in a browser, 394 lines diffed | 0 differences |

---

## Assumptions and decisions

Flagging everything I chose rather than read off the page.

1. **The stack.** Nothing in the HTML or the conversation named a backend, so I
   built against Supabase Postgres per your answer. The HTML makes no network
   calls at all — its "Refresh data" button opens a textarea for pasting a
   `GARMIN_DATA` block — so there was no existing API to match.
2. **Table names are mine.** `garmin_pulls`, `sleep_records`, `hrv_readings`,
   `body_battery_days`, `daily_stats`, `pull_missing_days`, `pull_partial_days`
   are not in the HTML; they are my names for the data's top-level keys. Column
   names are also mine, mapped 1:1 in `js/data-shape.js`.
3. **No `profiles` table.** Nothing in the HTML is user-level rather than
   pull-level, so `athlete` and `device` live on `garmin_pulls`. Adding a
   `profiles` table would have created two places to keep the same value.
4. **`meta.missing_days` and `meta.partial_days` are stored, not derived.** Both
   could be recomputed by comparing dates against the tables. They are kept
   explicit because the source carries them explicitly and the page's copy reads
   them directly.
5. **`stress_weeks` is stored but nothing renders it.** The key is in the source
   data; no chart or tile reads it. Stored so an import loses nothing.
6. **Race predictions are `text`, not `interval`.** The source has `"21:03"` and
   the page prints it verbatim. Converting would be a schema decision I did not
   want to make silently.
7. **`km` is `numeric(8,4)`** so four-decimal distances survive the round trip.
8. **The login screen, sign-out button, empty state and configuration message
   are new UI.** They did not exist in the original page, which had no auth.
   Everything else on screen is the original markup.
9. **The paste box now writes to the database.** The original only mutated an
   in-memory object; the same JSON is now validated the same way, then saved as
   a new pull.
10. **`tests/` and `scripts/` are mine**, not inferred from anything. They exist
    to prove the policies and to make the data loadable.
11. **`RLS` is enabled but `FORCE ROW LEVEL SECURITY` is not.** Forcing it would
    also bind the table owner, which would break migrations and seeding unless
    run as a role with `BYPASSRLS`. If you want it for defence in depth, add it
    after your migrations have run and only run future DDL as `postgres`:

    ```sql
    alter table public.garmin_pulls force row level security;  -- etc.
    ```

12. **`api/config.js` and `.vercelignore` are new, and exist only because of the
    host.** A static page cannot read Vercel environment variables, so one
    serverless route relays the two public ones; `.vercelignore` keeps
    `data/seed.json` (real health data) out of the public deployment. Neither
    contains any privileged credential.

---

## Deviations from the original page

- The `<style>` block became `css/tokens.css` + `css/app.css`, extracted
  mechanically, not retyped.
- The single inline `<script>` became modules under `js/`. The functions that
  draw things are the originals with `export` added; the module-level mutable
  window state became one `ctx` object returned by `computeWindows()`.
- `--supabase-js` is loaded from `esm.sh` via an import map, pinned to `2.120.0`,
  so there is no build step. Swap the import map for a bundler if you add one.
- ES modules need an HTTP origin, so the page no longer opens by double-clicking
  it. `npm run dev` provides one.
