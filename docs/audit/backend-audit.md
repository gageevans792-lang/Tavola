# Tavola Backend Audit

**Audit date:** 2026-12-16  
**Branch:** `claude/audit-backend-sXYkd`  
**Scope:** `src/app/api/`, `src/lib/`, `supabase/migrations/`, `vercel.json`, `src/lib/founder.ts`  
**Instructions:** Document only — no fixes applied.

---

## Executive Summary

The Tavola backend has a critical architectural bifurcation: `isFounder()` gates whether a user gets real Alpaca brokerage operations or a simulated DB-backed portfolio. The pattern is inconsistently applied. Multiple routes call live Alpaca APIs for _any_ authenticated user, one AI route has no authentication at all, and two separate routes allow any authenticated user to place real market orders on the founder's Alpaca account. Additionally, the `dispatch-market` cron is entirely absent from `vercel.json`, meaning autopilot, intraday checkpoints, alerts, daily briefings, and geopolitical analysis never run on a schedule.

---

## 1. SECURITY

### CRITICAL

#### SEC-01 · `src/app/api/ai/trade/route.ts` — Any user can place real Alpaca trades
`placeMarketOrder(symbol, action, qty)` is called after AI risk assessment with no founder check. Any authenticated Tavola user can trigger a real market order against the founder's live Alpaca account. The route calls the Alpaca REST API unconditionally after the Claude risk guard passes.

#### SEC-02 · `src/app/api/ai/auto-invest/route.ts:173` — Any user can execute real trades
`placeMarketOrder(ticker, side, qty)` is called in a loop over AI insight IDs without a founder check. Any authenticated user who has `ai_insights` rows can POST to `/api/ai/auto-invest` and place real Alpaca orders.

#### SEC-03 · `src/app/api/ai/crypto/route.ts:12` — No authentication; unauthenticated Claude API calls
The route's `POST` handler has no Supabase auth check. It calls `anthropic.messages.create()` using `claude-haiku-4-5-20251001` unconditionally. Any unauthenticated HTTP client can burn Anthropic API credits at will.

### HIGH

#### SEC-04 · `src/app/api/ai/chat/route.ts:51` — Alpaca account/positions fetched for all users
`getAccount()` and `getPositions()` are called to build portfolio context for the Claude chat without an `isFounder()` check. Every chat message from any user triggers two live Alpaca API calls. Additionally, the system prompt encodes an `ACTION:{}` JSON trade format that the route's post-processing parses — an injection-aware attacker could craft a chat message that the route's parser interprets as a trade instruction.

#### SEC-05 · `src/app/api/ai/autonomous/route.ts:160-163` — Alpaca calls for all users
`getAccount()` and `getPositions()` are called without founder guard. Any authenticated user triggers real Alpaca API calls for every POST to `/api/ai/autonomous`.

#### SEC-06 · `src/app/api/ai/letter/route.ts:47-50` — Alpaca calls for all users
`getAccount()` and `getPositions()` are called in `Promise.allSettled()` without founder check. Any user requesting their weekly portfolio letter silently triggers Alpaca API calls.

#### SEC-07 · `src/app/api/portfolio/analytics/route.ts:60-63` — Alpaca calls for all users
`getAccount()` and `getPositions()` are called in `Promise.all()` with no `isFounder()` guard. Any authenticated user viewing portfolio analytics triggers live Alpaca calls.

#### SEC-08 · `src/app/api/cron/dispatch-market/route.ts` — CRON_SECRET bypass when env var is unset
Auth logic: `const isVercelCron = req.headers.get('x-vercel-cron') === '1'; const hasSecret = ...; if (!isVercelCron && !hasSecret) return 401`. When `CRON_SECRET` is unset, `hasSecret` is always false. Any HTTP request including the `x-vercel-cron: 1` header passes the auth check, allowing unauthenticated triggering of all market cron dispatches. The same logic applies to `dispatch-weekly/route.ts`.

#### SEC-09 · `src/app/api/ai/intelligence/geopolitical-pulse/route.ts:174` — No CRON_SECRET validation
The cron check is `const isCron = req.headers.get('x-vercel-cron') === '1'` with no CRON_SECRET check at all. Any HTTP client sending `x-vercel-cron: 1` triggers a full Claude AI analysis run, burning Anthropic credits.

#### SEC-10 · `src/app/api/bank/account/route.ts:117` — Routing numbers stored in plaintext
Bank routing numbers are inserted directly into the `bank_connections` table as the `routing_number` column without encryption or masking. These are PII/financial data that should be encrypted at rest.

#### SEC-11 · `src/app/api/ai/intervention/check/route.ts:11` — No server-side input validation
Fields `equity`, `dayChangePct`, `vix`, `positionChanges`, and `holdings` are all consumed from the request body without any type or range validation. All numeric financial inputs are trusted from the client. A malicious client can supply arbitrary values to manipulate the AI intervention analysis.

#### MEDIUM

#### SEC-12 · `src/app/api/notifications/route.ts` — PATCH by `id` lacks UUID format validation
The PATCH handler uses a notification `id` from the query string to mark it read, with no UUID format validation before the Supabase query. Malformed or adversarial IDs pass through to the database query.

#### SEC-13 · `src/app/api/alpaca/orders/route.ts` — Alpaca GET not founder-gated
The GET handler fetches recent Alpaca orders via `getRecentOrders()` with no `isFounder()` check. Any authenticated user triggers Alpaca API calls and receives order history from the founder's account.

---

## 2. COMPLETENESS — STUBS / PLACEHOLDERS

### STUB-01 · `src/app/api/brokerage/connect/route.ts` — No real OAuth flow
Both GET and POST record `status: 'requested'` in the `brokerages` table but implement no OAuth redirect, callback, or token exchange. The `VALID_PROVIDERS` input check is present and correct, but there is no connectivity to any brokerage. This is a stub that silently accepts and records brokerage connection requests without doing anything.

### STUB-02 · `src/app/api/alpaca/orders/route.ts` — POST returns 405 ENDPOINT_REMOVED
`export async function POST()` returns `405 { code: 'ENDPOINT_REMOVED' }`. The POST handler is dead code. Any client POSTing to `/api/alpaca/orders` will get a 405 that is indistinguishable from a real routing error.

### STUB-03 · `src/app/api/bank/account/route.ts` — No real bank integration
The route stores routing/account numbers but has no Plaid, ACH, or banking API integration. It creates records in `bank_connections` only.

---

## 3. FOUNDER-ONLY GAPS

The `isFounder()` function checks `FOUNDER_USER_ID` and `FOUNDER_EMAIL` env vars. The following features silently degrade or are entirely unavailable to non-founder users.

### FOG-01 · Autopilot cron never runs for non-founders
`src/app/api/ai/autopilot/run/route.ts` GET handler (the cron path) reads `FOUNDER_USER_ID` from env and runs only for that user. Non-founder users can enable autopilot, their settings are saved, the POST handler (user-triggered) works for them — but the daily automated run never fires for them.

### FOG-02 · Portfolio Analytics returns Alpaca data only for founder
`src/app/api/portfolio/analytics/route.ts` has no founder gate: it calls real Alpaca and returns real data for the founder, but for non-founders it also calls real Alpaca (a security bug per SEC-07) and will return founder's portfolio data or error.

### FOG-03 · Portfolio Intelligence returns empty for non-founders
`src/app/api/portfolio/intelligence/route.ts` correctly returns `EMPTY_INTELLIGENCE` for non-founders (health_score: 0, no holdings analysis). Users with simulated portfolios get a blank intelligence report with no AI analysis. This is a silently degraded experience with no user-facing explanation.

### FOG-04 · Performance route returns all-zeros for non-founders
`src/app/api/performance/route.ts` correctly gates with `isFounder()` but returns a flat-zero equity curve for non-founders. All performance metrics (Sharpe ratio, max drawdown, win rate, monthly returns) show zero. No message explains to the user why.

### FOG-05 · Weekly letter uses Alpaca data without founder check
`src/app/api/ai/letter/route.ts` POST calls Alpaca for all users. Non-founders receive a letter generated from founder's Alpaca data (or empty data if Alpaca fails).

### FOG-06 · Alerts monitor generates notifications from founder's Alpaca positions
`src/app/api/alerts/monitor/route.ts` fetches the founder's live Alpaca positions, then creates alert notifications for ALL users who have completed onboarding. Non-founder users receive alerts based on the founder's portfolio, not their own simulated holdings.

### FOG-07 · Daily briefing is global, not user-scoped
`src/app/api/ai/intelligence/daily-briefing/route.ts` stores one briefing in `daily_briefings` table with no `user_id`. All users see the same global market briefing. This is by design but means personalization is impossible without schema changes.

### FOG-08 · Intraday checkpoint runs for all autopilot users but non-founder trades are simulated
`src/app/api/ai/intraday/checkpoint/route.ts` runs for all users with `autopilot_settings.enabled = true`. For non-founders, trades are inserted as `pending_window` rows and never executed. Users are not told their intraday trades are simulated.

---

## 4. BROKEN FUNCTIONALITY

### BRK-01 · `src/app/api/tax/harvest-scan/route.ts:44` — `synced_holdings` table does not exist
The non-founder path at line 44 queries `.from('synced_holdings')`. This table is never created in any migration (all 24 migration files checked). The simulated portfolio uses `holdings` table. Every non-founder tax harvest scan POST will fail with a Supabase table-not-found error, silently returning an empty opportunities array or a 500.

### BRK-02 · `vercel.json` missing `dispatch-market` cron
`vercel.json` only schedules `dispatch-weekly` (every Sunday at 02:00 UTC). The `dispatch-market` route, which dispatches autopilot, alerts-monitor, daily-briefing, send-daily-briefing, geopolitical-pulse, and intraday-checkpoint, has no Vercel cron schedule. These features never run automatically on the production deployment. The only way they run is via manual HTTP calls with the cron secret.

### BRK-03 · `src/app/api/email/send-daily-briefing/route.ts:69` — Email hardcoded to one address
The briefing email is sent to the hardcoded address `gage@tavola.finance` regardless of which user triggered the route or whether the route is called from the cron dispatcher. No other users ever receive a daily briefing email.

### BRK-04 · `src/app/api/ai/autopilot/run/route.ts (GET):439` — Returns 500 if `FOUNDER_USER_ID` unset
The cron GET path reads `process.env.FOUNDER_USER_ID` and returns `{ error: 'FOUNDER_USER_ID not configured' }` with status 500 if unset. The cron job will consistently fail in any deployment where this env var is missing.

### BRK-05 · `src/app/api/performance/route.ts` — Equity history is simulated random walk even for founder
The founder's equity history chart is generated by a seeded LCG random walk (`generateHistory`) based on the current Alpaca equity value, not from real historical equity data. The `equity_history` table (defined in migrations) is never read. Historical performance charts display mathematically generated data, not actual portfolio history.

### BRK-06 · `src/app/api/ai/intelligence/daily-briefing/route.ts` — Cron check bypasses CRON_SECRET
The cron check for daily-briefing uses only `req.headers.get('x-vercel-cron') === '1'` with no secret validation (unlike dispatch-market/dispatch-weekly). Any request with that header triggers a full Claude-powered briefing generation, burning credits.

---

## 5. TYPE SAFETY

### TS-01 · `src/app/api/ai/autonomous/route.ts` — No `isFounder` check; Alpaca types returned as-is
`getAccount()` and `getPositions()` return raw Alpaca API types. All `parseFloat()` conversions are unguarded — if Alpaca returns unexpected formats, silent `NaN` propagates into Claude prompts.

### TS-02 · `src/app/api/portfolio/analytics/route.ts` — All portfolio values via `parseFloat` with no NaN guard
`parseFloat(account.equity)`, `parseFloat(p.unrealized_pl)`, etc. are used without `isNaN()` checks. If Alpaca returns non-numeric strings, the analytics calculations produce `NaN` silently returned to the client.

### TS-03 · `src/app/api/ai/attribution/route.ts:140` — `ai_decisions.insert` accepts unvalidated client fields
The POST handler at line 138 inserts `b.session_type`, `b.symbol`, `b.action`, `b.qty`, `b.confidence`, etc. from the request body after a minimal required-fields check. `qty`, `confidence`, and `price_at_decision` are cast to whatever the client sends; no numeric range validation is applied.

### TS-04 · `src/app/api/ai/chat/route.ts` — `any` cast on action parsing
The route parses `ACTION:{}` blocks from Claude's response text using string matching. The parsed object is cast without schema validation before being used to trigger trade logic.

### TS-05 · `src/app/api/ai/intervention/check/route.ts` — All fields unchecked `unknown` → used as number
`equity`, `dayChangePct`, `vix` are read from body and passed directly to Claude prompt construction with no type assertion or numeric validation.

---

## 6. DEAD CODE

### DEAD-01 · `src/app/api/alpaca/orders/route.ts` — `POST` is permanently removed
`export async function POST()` returns `{ code: 'ENDPOINT_REMOVED', message: '...' }` with status 405. This export is dead code that could be deleted.

### DEAD-02 · `src/app/api/performance/route.ts` — `equity_history` table never read
Migration `003_onboarding.sql` or later migrations create an `equity_history` table but it is never queried in `performance/route.ts` — the equity chart is generated synthetically.

### DEAD-03 · `src/app/api/backtest/run/route.ts` — Trailing deployment comment
Line at EOF: `// deployed Tue Jun 9 11:43:38 UTC 2026` — this appears to be an accidental leftover from a deployment script.

---

## 7. CRON JOBS

### Configuration (`vercel.json`)

| Schedule | Path | Description |
|---|---|---|
| `0 2 * * 0` (Sun 02:00 UTC) | `/api/cron/dispatch-weekly` | Dispatches 13f-sync and harvest-scan |
| _(not scheduled)_ | `/api/cron/dispatch-market` | Should dispatch autopilot, alerts-monitor, daily-briefing, send-daily-briefing, geopolitical-pulse, intraday-checkpoint |

**`dispatch-market` is not in `vercel.json`** — it never runs automatically (see BRK-02).

### dispatch-weekly (`0 2 * * 0`)
- Calls `/api/data/13f/sync` (SEC EDGAR 13F sync — global data, no user scope)
- Calls `/api/tax/harvest-scan` (cron GET path — founder-only)
- Auth: `x-vercel-cron: 1` header OR `Bearer {CRON_SECRET}`. Vulnerable to bypass when `CRON_SECRET` unset (SEC-08).

### dispatch-market (unscheduled)
Dispatches on a time-slot schedule (market open, mid-day, close) depending on current UTC hour:
- `/api/ai/autopilot/run` — founder-only cron path
- `/api/alerts/monitor` — runs for all users, Alpaca-sourced alerts (FOG-06)
- `/api/ai/intelligence/daily-briefing` — global briefing generation
- `/api/email/send-daily-briefing` — sends only to `gage@tavola.finance` (BRK-03)
- `/api/ai/intelligence/geopolitical-pulse` — no CRON_SECRET validation (BRK-06)
- `/api/ai/intraday/checkpoint` (POST) — runs for all autopilot users, simulated for non-founders

### Non-founder cron behavior summary
| Cron feature | Non-founder behavior |
|---|---|
| Autopilot run | Never triggers (cron only runs for founder) |
| Tax harvest scan | Errors silently (`synced_holdings` missing) |
| Alerts monitor | Receives alerts based on founder's Alpaca positions |
| Intraday checkpoint | Runs, but trades are simulated (`pending_window` rows) |
| Daily briefing | Receives same global briefing as all users |
| Email briefing | Never receives (hardcoded to `gage@tavola.finance`) |

---

## 8. DATABASE

### Missing Tables

| Table referenced in code | Migration status |
|---|---|
| `synced_holdings` | **NOT FOUND in any migration.** Referenced in `src/app/api/tax/harvest-scan/route.ts:44` for non-founder path. |

### Tables Created but Never Queried

| Table | Created in | Never read by |
|---|---|---|
| `equity_history` | Migrations | `src/app/api/performance/route.ts` (uses synthetic data instead) |

### Missing RLS Policies

| Table | Issue |
|---|---|
| `notifications` | Migration `008` creates the table without RLS enabled; migration `015` adds RLS but only adds SELECT policy. No INSERT policy is defined in migrations — route relies on Supabase anon key INSERT which may be blocked depending on Supabase project settings. |
| `deposits` | Stripe webhook uses `createClient()` (anon key) to INSERT into `deposits`. If RLS restricts anon inserts, webhook deposits will silently fail. |
| `bank_connections` | No explicit RLS policy found in migrations for this table, though the route uses anon client for reads/writes. |

### Duplicate Table Definitions

`autonomous_sessions` is defined in two migrations:
- Migration `009_ai_decisions.sql` — `CREATE TABLE IF NOT EXISTS autonomous_sessions`
- Migration `014_missing_tables.sql` — `CREATE TABLE IF NOT EXISTS public.autonomous_sessions`

Both use `IF NOT EXISTS` so no runtime error, but the schema definition is duplicated.

`transfer_history` and `recurring_deposits` are similarly defined in multiple migrations.

### Schema Gaps

- `trades` table has a `cancel_token` column referenced by `src/app/api/ai/intraday/cancel/route.ts:27`, but this column is not visible in the core `trades` table definition in migration `006_missing_tables.sql`. It may have been added in `012_intraday_checkpoints.sql` — worth verifying.
- `autopilot_settings` referenced throughout the codebase; defined in `004_autopilot.sql` with RLS on `user_id`.

---

## 9. APPENDIX — FILES AUDITED

### API Routes (`src/app/api/`)
All 64 route files in the following directories were read:

`ai/attribution`, `ai/autonomous`, `ai/auto-invest`, `ai/analyze`, `ai/chat`, `ai/crypto`, `ai/autopilot/history`, `ai/autopilot/status`, `ai/autopilot/run`, `ai/intelligence/geopolitical-pulse`, `ai/intelligence/daily-briefing`, `ai/intervention/history`, `ai/intervention/check`, `ai/ipo`, `ai/onboarding-plan`, `ai/letter`, `ai/predict`, `ai/trade`, `ai/strategy`, `ai/intraday/cancel`, `ai/intraday/checkpoint`, `ai/market-commentary`, `alerts/monitor`, `alpaca/orders`, `alpaca/portfolio`, `alpaca/positions`, `alpaca/sync`, `backtest/run`, `bank/account`, `bank/schedule`, `bank/transfers`, `brokerage/connect`, `cron/dispatch-weekly`, `cron/dispatch-market`, `crypto`, `data/13f/signals`, `data/13f/sync`, `email/send-daily-briefing`, `ipo`, `market/snapshot`, `market/brief`, `market/clock`, `market/signals`, `market/news`, `market/sentiment`, `market/movers`, `market/tickers/search`, `notifications`, `notifications/unread-count`, `notifications/settings`, `performance`, `portfolio/analytics`, `portfolio/chart`, `portfolio/intelligence`, `recommendations`, `recommendations/[id]`, `stripe/webhook`, `stripe/create-session`, `trades`, `tax/harvest-scan`, `tax/opportunities`, `tax/settings`, `waitlist`

### Library Files (`src/lib/`)
`founder.ts`, `supabase/client.ts`, `supabase/server.ts`

### Migrations (`supabase/migrations/`)
All 24 migration files: `001`–`023` plus `20250608_predictive_signals.sql`

### Configuration
`vercel.json`

---

## 10. PRIORITY REMEDIATION ORDER

| Priority | Finding | Risk |
|---|---|---|
| P0 | SEC-01, SEC-02 | Real Alpaca trades placed by any authenticated user |
| P0 | SEC-03 | Unauthenticated Claude API access — unbounded cost |
| P0 | BRK-02 | `dispatch-market` missing from `vercel.json` — entire cron system inoperative |
| P0 | BRK-01 | `synced_holdings` missing — non-founder tax harvest always broken |
| P1 | SEC-04, SEC-05, SEC-06, SEC-07, SEC-13 | Unnecessary Alpaca API calls for all users |
| P1 | SEC-08, SEC-09, BRK-06 | Cron auth bypass when `CRON_SECRET` unset |
| P1 | FOG-06 | All users get alerts based on founder's positions |
| P2 | SEC-10 | Routing numbers stored in plaintext |
| P2 | SEC-11 | No server-side validation on intervention inputs |
| P2 | BRK-03 | Daily briefing email hardcoded to one address |
| P2 | FOG-01 | Autopilot cron never fires for non-founders |
| P3 | TS-* | Type safety gaps across multiple routes |
| P3 | DEAD-* | Dead code cleanup |
