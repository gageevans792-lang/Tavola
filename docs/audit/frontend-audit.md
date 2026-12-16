# Tavola Frontend Audit

**Date:** 2026-12-16  
**Scope:** `src/app/(dashboard)/`, `src/app/(auth)/login/`, `src/app/page.tsx`  
**Branch:** `claude/audit-frontend-sXYkd`  
**Note:** Read-only audit — nothing was changed.

---

## 1. Missing Loading States

### 1a. Missing `loading.tsx` files

The following dashboard routes have no `loading.tsx`, meaning Next.js App Router has no Suspense boundary fallback for them. Users navigating directly to these URLs will see a blank or layout-only page until the client component hydrates and fetches data.

| Route | File |
|---|---|
| `/autonomous` | `src/app/(dashboard)/autonomous/page.tsx` |
| `/bank` | `src/app/(dashboard)/bank/page.tsx` |
| `/crypto` | `src/app/(dashboard)/crypto/page.tsx` |
| `/deposit` | `src/app/(dashboard)/deposit/page.tsx` |
| `/ipo` | `src/app/(dashboard)/ipo/page.tsx` |
| `/options` | `src/app/(dashboard)/options/page.tsx` |
| `/recommendations` | `src/app/(dashboard)/recommendations/page.tsx` |
| `/settings` | `src/app/(dashboard)/settings/page.tsx` |
| `/strategy` | `src/app/(dashboard)/strategy/page.tsx` |
| `/tax` | `src/app/(dashboard)/tax/page.tsx` |

**Note:** Most of these pages include inline skeleton loading states (via `useState(true)` on `loading`), which cover the post-hydration fetch, but _not_ the pre-hydration blank flash on initial hard-load.

### 1b. Mismatched `loading.tsx` on a redirect page

`src/app/(dashboard)/insights/loading.tsx` exists and shows a skeleton UI, but `/insights/page.tsx` is a one-line redirect stub ("AI Insights has moved"). The skeleton will flash briefly before the redirect — confusing and unnecessary.

### 1c. Dashboard AutoPilot section: no loading state

`src/app/(dashboard)/dashboard/page.tsx`: the AutoPilot card renders immediately with "0 of 3 complete" and the hardcoded "Analyzing markets" label before the `/api/ai/autopilot/status` fetch completes. There is no skeleton or placeholder for this card while the fetch is in-flight.

---

## 2. Missing Error Handling

### 2a. Dashboard — silent fetch failures

`src/app/(dashboard)/dashboard/page.tsx` makes 9+ parallel `fetch()` calls on mount. Many are wrapped in bare `.catch(() => {})` blocks, meaning network or server errors are swallowed entirely and the section simply shows nothing (or stale zeros). Specifically:

- `/api/portfolio/chart` — fails silently; equity chart stays empty
- `/api/ai/predict` — fails silently; prediction widget shows nothing
- `/api/market/clock` — fails silently; market status widget is blank
- `/api/ai/intraday/checkpoint` — fails silently; checkpoint section stays empty
- `/api/ai/intelligence/geopolitical-pulse` — fails silently
- `/api/brokerage/connect` — fails silently; brokerage CTA may not render

Only the portfolio intelligence section surfaces an error to the user.

### 2b. AutoPilot page — silent cancellation failure

`src/app/(dashboard)/autopilot/page.tsx` line ~464: `handleCancelTrades` swallows the catch entirely (`catch { /* non-fatal */ }`). If the cancel API fails, the trade still shows as removed from the UI (via `setPendingTrades` filter), giving the user false confirmation.

### 2c. Tax page — multiple silent failures

`src/app/(dashboard)/tax/page.tsx`:
- `fetchData`: if either `Promise.all` fetch fails, `loading` becomes `false` but no error state is shown — the empty state renders as if there are genuinely no opportunities.
- `handleHarvest`: optimistically sets "Logged" but no rollback or error on PATCH failure.
- `handleScan`: if POST fails, no feedback shown.
- `handleSaveSettings`: on failure, no error message is displayed.

### 2d. Crypto page — no error state

`src/app/(dashboard)/crypto/page.tsx`: if `/api/crypto` fails, prices remain empty with `loading: false` and an empty price grid is shown — indistinguishable from "no data" vs. "API error". Same for positions: `fetchPositions` failure shows empty holdings silently.

### 2e. IPO page — no error state

`src/app/(dashboard)/ipo/page.tsx`: if `/api/ipo` fails, the empty state renders "No Scheduled IPOs" even on a network error.

### 2f. Recommendations page — silent fetch failure

`src/app/(dashboard)/recommendations/page.tsx`: on fetch error, the empty state renders "No Recommendations" instead of an error UI.

### 2g. Chat page — no error boundary

`src/app/(dashboard)/chat/page.tsx`: no `error.tsx` boundary at the route level. Trade confirmation errors are caught and shown inline, but unhandled rendering exceptions will produce a React crash with no recovery path.

### 2h. Intelligence page — silent sync call

`src/app/(dashboard)/intelligence/page.tsx`: calls `/api/alpaca/sync` on every page load. If this fails (e.g., Alpaca is down), the page proceeds silently with potentially stale data displayed as fresh.

### 2i. Bank page — disconnect failure not surfaced

`src/app/(dashboard)/bank/page.tsx` `handleDisconnect`: the `fetch('/api/bank/account', { method: 'DELETE' })` has no `.catch()` — if the DELETE fails, `onDisconnected()` is called anyway (via `finally`), clearing the UI while the account remains linked server-side.

---

## 3. Empty State Handling

Empty states are generally well-handled across the application. The following specific gaps were found:

### 3a. Performance page — empty chart with no explanation

`src/app/(dashboard)/performance/page.tsx`: when equity history is empty, the chart section renders an "Empty" state, but other sub-sections (AI accuracy, monthly returns heatmap) will show zeros/dashes without an explanation that the lack of trade history is the root cause.

### 3b. Recommendations page — no link to generate recommendations

`src/app/(dashboard)/recommendations/page.tsx` empty state text: "Generate recommendations from Analyze on the Dashboard or run AutoPilot." — but there is no link/CTA to those features, leaving users on a dead-end screen.

---

## 4. Broken Features

### 4a. AutoPilot status hardcoded in Dashboard

`src/app/(dashboard)/dashboard/page.tsx` ~line 455: the AutoPilot status indicator always renders with an animated gold pulse dot and the text "Analyzing markets", regardless of whether AutoPilot is enabled or the actual status fetched from `/api/ai/autopilot/status`. The fetched `autopilotData` is not used to update this display.

### 4b. Bank page "Load more" re-fetches the same page

`src/app/(dashboard)/bank/page.tsx` `loadMoreTransfers()` function (line 619): calls `fetch('/api/bank/transfers')` with no offset or cursor parameter. It re-fetches the same first batch of transfers, then deduplicates — so "Load more" never actually loads additional records. This is a non-functional pagination button.

### 4c. Settings "Delete Account" does not delete the account

`src/app/(dashboard)/settings/page.tsx` `handleDeleteAccount()`: only calls `supabase.auth.signOut()`. No server-side deletion of user data, portfolio records, or the Supabase Auth user occurs. The UI says "Request submitted. Contact support@tavola.ai to complete account deletion." — but the button's label "Confirm Delete" implies the action is complete, not pending support intervention.

### 4d. Deposit page silently converts to beta mode on payment failure

`src/app/(dashboard)/deposit/page.tsx` lines 54–65: when the Stripe session creation fails (or Stripe is not configured), the page silently sets `betaMode = true` and shows a banner saying to contact support. No explicit error message is shown; the user may not understand why the deposit didn't proceed.

### 4e. Chat router imported but unused

`src/app/(dashboard)/chat/page.tsx`: `useRouter` is imported and assigned (`const router = useRouter()`), but its only usage is a no-op `void router` comment. This is dead code.

### 4f. Chat history is in-memory only

`src/app/(dashboard)/chat/page.tsx`: conversation state lives entirely in React state. Navigating away (or refreshing) discards the full conversation history. There is no session persistence, no draft save, and no mention to the user that history is not saved.

### 4g. Landing page stats are hardcoded placeholders

`src/app/page.tsx` line 36–41: the hero stats (`$2.4B` AUM, `1.6×` Sharpe Ratio) are hardcoded strings unconnected to any real data. The waitlist count _is_ fetched live, but performance figures are static.

### 4h. Landing page FAQ contains stale beta date

`src/app/page.tsx` line 29: "Real accounts coming Q3 2025." — it is now December 2026; this is 15+ months out of date.

---

## 5. Placeholder / Coming-Soon Pages

The following pages are non-functional stubs or coming-soon placeholders reachable from the navigation:

| Route | Status |
|---|---|
| `/options` | Full "coming soon" page with waitlist form; no trading functionality |
| `/insights` | Redirect stub ("AI Insights has moved") pointing to `/intelligence` |
| `/settings` → Security → 2FA | "Planned Q3 2026" badge; toggle is non-functional |

**Settings Quick Links** (`src/app/(dashboard)/settings/page.tsx` line 338) still links to `/insights` (the redirect stub). Users clicking "AI Insights" in Quick Links land on a redirect page instead of going directly to `/intelligence`.

---

## 6. Mobile / Responsive Issues

### 6a. Recommendations table loses columns on mobile

`src/app/(dashboard)/recommendations/page.tsx`: the desktop grid uses `grid-cols-[90px_64px_56px_1fr_96px_130px_84px_28px]` — 8 columns hidden at `sm:hidden`. The mobile layout in its place is a simplified card row. This is handled deliberately, but the mobile card does not show the "Outcome %" column, so users on mobile have no way to see trade outcomes without expanding each row.

### 6b. Crypto holdings P&L hidden on mobile

`src/app/(dashboard)/crypto/page.tsx`: the P&L column in the holdings table uses `hidden sm:table-cell`. On mobile, users can only see Asset and Value — no profit/loss information.

### 6c. IPO table shows only 3 columns on mobile

`src/app/(dashboard)/ipo/page.tsx`: Ticker, Exchange, Price Range, and Deal Size columns are all hidden on small/medium screens. The mobile view shows only Company, Date, and Actions — no price or exchange information.

### 6d. Dashboard hero section not tested for very small screens

`src/app/(dashboard)/dashboard/page.tsx`: the portfolio value section uses `text-5xl sm:text-6xl` typography and multiple absolute-positioned elements. On screens narrower than 375px (e.g., iPhone SE), the layout may overflow.

---

## 7. UX Gaps

### 7a. `<a href>` used instead of `<Link>` (causes full page reloads)

Using raw `<a>` elements for internal navigation bypasses Next.js client-side routing, causing full page reloads and loss of scroll position:

| File | Line(s) | Destination |
|---|---|---|
| `(dashboard)/dashboard/page.tsx` | ~455, ~460 | `/deposit`, `/settings` |
| `(dashboard)/autopilot/page.tsx` | ~172 | `/holdings` |
| `(dashboard)/recommendations/page.tsx` | ~292 | `/intelligence?ticker=…` |

### 7b. Intelligence page blocks full-screen on initial load

`src/app/(dashboard)/intelligence/page.tsx`: the AnalyzingOverlay component covers the full screen while loading. If the analysis API times out or is slow, users are blocked from viewing _any_ content (even stale/cached data). There is no timeout or fallback that removes the overlay after a maximum wait time.

### 7c. AutoPilot "Run Now" blocked when AutoPilot is disabled

`src/app/(dashboard)/autopilot/page.tsx`: the "Run Now" button is disabled and styled as inactive when AutoPilot is off. Users who want to run a one-off analysis must first enable AutoPilot. This is by design per the UI copy ("Enable AutoPilot to trigger a run"), but the relationship is non-obvious and the button gives no tooltip or explanation when hovered/focused.

### 7d. Settings has no URL-driven section state

`src/app/(dashboard)/settings/page.tsx`: section navigation uses local `useState` — switching tabs does not update the URL. Users cannot deep-link to a specific settings section (e.g., `/settings#notifications`) and the browser back button does not restore the previous tab.

### 7e. Intelligence sentiment scores not auto-loaded

`src/app/(dashboard)/intelligence/page.tsx`: AI sentiment scores for holdings are loaded on-demand per-ticker via a "Load" button. On first visit with a large portfolio, users see a column of "Load" buttons with no hint that scores are available. There is no "Load all" option.

### 7f. Autopilot settings persist to localStorage as fallback

`src/app/(dashboard)/autopilot/page.tsx` lines 319–338: settings fall back to localStorage when the API is unavailable. This is a reasonable offline resilience pattern, but if the API silently returns stale/incorrect data, localStorage values silently override it. There is no visual indication when settings are coming from localStorage vs. the server.

### 7g. Deposit page "Redirecting" label truncated

`src/app/(dashboard)/deposit/page.tsx` line 139: loading state text is `'Redirecting'` (no trailing period or ellipsis). Minor, but inconsistent with other loading labels in the app which use `'...'` or `'ing...'`.

---

## 8. Accessibility Issues

### 8a. Filter/tab buttons missing ARIA roles

Multiple pages use `<button>` elements as tab-style filters without `role="tab"`, `aria-selected`, or a `role="tablist"` wrapper:

| File | Component |
|---|---|
| `(dashboard)/trades/page.tsx` | Filter tabs (All / Filled / Canceled) |
| `(dashboard)/markets/page.tsx` | News filter buttons |
| `(dashboard)/recommendations/page.tsx` | Filter buttons (All / Pending / Accepted…) |
| `(dashboard)/performance/page.tsx` | Period selector (1M / 3M / 6M / 1Y / All) |
| `(dashboard)/intelligence/page.tsx` | Analysis / Letters tab switcher |

Screen readers will announce these as generic buttons rather than tabs, breaking the interaction model for keyboard users.

### 8b. Intelligence tab switcher missing `role="tablist"` / `role="tab"` / `aria-selected`

`src/app/(dashboard)/intelligence/page.tsx`: the two tabs "Portfolio Analysis" and "Weekly Letters" are plain `<button>` elements with no ARIA tab semantics. Active state is indicated only by visual styling (bottom border color).

### 8c. Markets news items lack descriptive aria-labels

`src/app/(dashboard)/markets/page.tsx`: news items render as `<a>` elements with the article title as link text. When articles have generic titles, screen readers will not have enough context. No `aria-label` or `aria-describedby` supplementing the headline.

### 8d. Chat suggested prompts lack descriptive labels

`src/app/(dashboard)/chat/page.tsx`: suggested prompt buttons rely entirely on their visible text as the accessible name. While this is acceptable, the buttons do not indicate their role as "example prompts" to screen readers (no `aria-label` prefix or surrounding `<fieldset>`).

### 8e. AutoPilot toggle: square shape not communicated to assistive tech

`src/app/(dashboard)/autopilot/page.tsx` `AutopilotToggle` component: has `aria-label` ("Enable/Disable AutoPilot") and `role` defaults to `button` — acceptable. However, the visual `<span>` knob inside has no `aria-hidden="true"`, so screen readers may attempt to announce it as extra content.

### 8f. Bank connect flow: bank selector buttons not keyboard-grouped

`src/app/(dashboard)/bank/page.tsx` `ConnectFlow`: bank selection uses a grid of `<button>` elements with no `role="radiogroup"` / `role="radio"` grouping. Keyboard users navigating by tab will step through each bank individually with no semantic grouping cue.

### 8g. IPO table action buttons lack unique accessible names

`src/app/(dashboard)/ipo/page.tsx`: "Set Alert" and "Watchlist" buttons repeat the same label across all table rows. Screen readers announce e.g. "Set Alert, button" with no context about which IPO. Each button should include the company name in `aria-label` (e.g., `aria-label="Set alert for Acme Corp IPO"`).

### 8h. Recommendations expanded row toggle lacks expanded state announcement

`src/app/(dashboard)/recommendations/page.tsx`: row expand buttons use `<button>` with no `aria-expanded` attribute. Screen readers cannot tell users whether a row is expanded or collapsed.

### 8i. Performance chart: Recharts SVG has no accessible fallback

`src/app/(dashboard)/performance/page.tsx`: Recharts SVG charts have no `aria-label`, `role="img"`, or textual summary. The equity curve and monthly returns heatmap are completely invisible to screen readers.

---

## 9. Additional Notes

### 9a. No `error.tsx` at the dashboard route group level

`src/app/(dashboard)/` has no `error.tsx`. An unhandled exception in any dashboard page will render Next.js's default error UI (or a blank screen) with no branded recovery path or way for the user to navigate back.

### 9b. Auth `(auth)` route group has no error boundary

Similarly, `src/app/(auth)/` has no `error.tsx`. Login/signup failures that escape the try/catch will crash silently.

### 9c. Settings "Quick Links" links to deprecated `/insights`

`src/app/(dashboard)/settings/page.tsx` line 338: the Quick Links grid includes `{ href: '/insights', label: 'AI Insights' }`. This routes to a redirect page. It should link to `/intelligence` directly.

### 9d. `autonomous/page.tsx` has no `loading.tsx` and no error boundary

`src/app/(dashboard)/autonomous/page.tsx` (AI Agent page): loads strategy and portfolio data in parallel on mount. Neither fetch has an error state shown to the user. Failed fetches silently show empty widgets.

### 9e. Landing page trust badges unverified

`src/app/page.tsx` lines 95–101: the trust bar displays "SEC Compliant Framework", "SOC 2 Type II", and "SIPC Protected". In the context of a paper-trading beta, these claims may be misleading to users who interpret them as current certifications of the live product.

---

## Summary Matrix

| Category | Count | Severity Distribution |
|---|---|---|
| Missing loading states | 11 | 10 minor, 1 medium |
| Missing error handling | 9 | 3 high, 4 medium, 2 low |
| Empty state gaps | 2 | 1 medium, 1 low |
| Broken features | 8 | 2 high, 4 medium, 2 low |
| Placeholder pages | 3 | as-designed |
| Mobile/responsive | 4 | 2 medium, 2 low |
| UX gaps | 7 | 2 high, 3 medium, 2 low |
| Accessibility | 9 | 2 high, 5 medium, 2 low |

**High-priority issues to address first:**
1. Dashboard AutoPilot status is hardcoded (always shows "Analyzing markets") — misleads users
2. Bank "Load more" re-fetches the same page — non-functional
3. Settings "Delete Account" only signs out — no actual deletion
4. Intelligence page full-screen overlay has no timeout/escape
5. IPO/crypto/recommendations/tax pages show empty state on API error with no way to distinguish from "no data"
6. Missing `error.tsx` at dashboard group level
7. Multiple ARIA tab role issues preventing keyboard/screen-reader navigation
