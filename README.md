# TripSplit

> **GDG IIT Patna x Hack2Skill Hackathon Project** — Collaborative Group Trip Planner with Multi-Stop Routes, Late-Joiner-Aware Expense Splitting, and Optimal Debt Settlement.

- **Live Deployment:** `https://your-tripsplit-deployment.vercel.app` *(update after deploying to Vercel)*
- **GitHub Repository:** `https://github.com/your-username/tripsplit` *(update with your repo URL)*

---

## Overview

Group trips rarely follow a simple A-to-B path, and not everyone joins on Day 1 or stays until the end. **TripSplit** solves both planning and settling in one mobile-first collaborative web app:

1. **Multi-stop route planning** with fractional stop ordering, drag-and-drop + mobile button reordering, per-leg travel modes, and an interactive OpenStreetMap/Leaflet map.
2. **Late-joiner & early-leaver fairness** evaluated at day granularity in the trip's timezone, with snapshot participant lists and explicit admin overrides.
3. **100% deterministic integer money math** (paise / cents / minor units via `Intl`), fair deterministic rounding, and optimal debt simplification.
4. **Real multi-user collaboration** backed by Supabase Postgres, atomic PL/pgSQL RPCs, optimistic concurrency (`409 Conflict` merge dialog), and 4-second revision polling.

---

## Features

### Core Requirements
- **Trip & Group Management:** Create trips with origin, destination, dates, currency, and timezone; invite via 6-character unambiguous join code (`ABCDEFGHJKLMNPQRSTUVWXYZ23456789`), shareable `/join/<code>` link, WhatsApp share, and QR code.
- **Role-Based Access:** Trip `admin` (manage members, backdate join/leave dates, override late-joiner eligibility, edit settings, close/reopen trip, delete any item) and `member` (add/edit own expenses, edit route, mark self as left). Returning users can recover their member session via `"I'm already in this trip"`.
- **Multi-Stop Routes:** Origin, destination, and unlimited intermediate stops; insert between any two stops (`"Add stop after Jaipur"`), drag-and-drop + up/down reordering, arrival/departure times, stay duration, notes, and per-leg travel mode (`car`, `bus`, `train`, `flight`, `bike`, `walk`).
- **Expense Tracking:** Equal and Exact splits, pre-booked fixed costs (`Fixed` / `Planned` badges), payer-in-split handling (zero self-debt), soft-delete with 10-second Undo, search & category/person filters.
- **Live Balances & End-of-Trip Analysis:** Real-time net balances, total/daily/per-person averages, Recharts category donut & zero-filled day-wise spending bar chart, paid-vs-consumed table, and minimized settlement plan.

### Extra Features (Implemented & Working)
1. **Isolated Live Demo Trip (`POST /api/demo`):** One-click `"Try the live demo"` creates a fresh Rajasthan Trip (Delhi → Jaipur → Ajmer → Pushkar → Udaipur; Aman, Riya, Karan, and late-joiner Neha on Day 4) with dates relative to today so evaluators never collide.
2. **Interactive Leaflet Route Map:** OpenStreetMap canvas with numbered markers, solid road/rail lines, dashed flight lines, and haversine + speed-table travel estimates (skips ungeocoded stops gracefully).
3. **Geocoding Autocomplete (`/api/geocode`):** Debounced Nominatim search (1 req/sec rate-respecting, descriptive User-Agent) that degrades gracefully to manual entry if offline.
4. **AI Stop Tips (`/api/trips/[id]/stops/[stopId]/suggest`):** Optional Gemini free-tier suggestions (places, local food, best time, safety tip) with strict Zod JSON schema, cached in `stop_suggestions`, rate-limited, clearly labelled `"AI suggestion — verify locally"`, and hidden gracefully when `GEMINI_API_KEY` is absent. Never touches money or settlement.
5. **Settlement UX:** Mark-as-paid tracking with partial-payment remainder recalculation, `upi://pay` deep links for INR, WhatsApp summary sharing, CSV export, print stylesheet, and shareable read-only report (`/trip/[id]/report?code=...`).
6. **Budget Tracking:** Optional trip budget progress bar on Overview and Fixed vs. Variable breakdown in Analysis.
7. **Receipt URL & Activity Feed:** Optional receipt links on expenses and live `"who changed what"` feed.
8. **Installable PWA & Offline Read Fallback:** Web App Manifest (`/manifest.webmanifest`) + cached snapshot banner (`"Offline — showing last synced data"`).

---

## Tech Stack & Declared Boilerplate

- **Declared Boilerplate:** `create-next-app@15` (App Router, TypeScript, Tailwind CSS) and `shadcn/ui` (`@base-ui/react` primitives + `lucide-react` icons).
- **Frontend:** Next.js 15, React 19, TypeScript (strict), Tailwind CSS v4, TanStack Query, `@dnd-kit`, Recharts, Leaflet + OpenStreetMap, `qrcode`, `sonner`.
- **Backend & Database:** Next.js Route Handlers, `zod` validation, `date-fns` / `date-fns-tz`, Supabase Postgres (`@supabase/supabase-js`) accessed **exclusively server-side** with `SUPABASE_SERVICE_ROLE_KEY`. RLS is enabled on all tables with zero `anon` policies.
- **Testing:** Vitest (unit + property-based tests) and Playwright (multi-context E2E smoke test & screenshot automation).

---

## Architecture

```mermaid
flowchart LR
  Browser["Browser (Mobile / Desktop)\nBearer Token in localStorage"] -->|HTTPS + Authorization Bearer| API["Next.js 15 App Router API Routes\n(Zod + Auth + Role Checks)"]
  API -->|Pure Deterministic TS| Money["/lib/money\n(Splits, Balances, Bitmask-DP Settlement)"]
  API -->|Service Role Key Only| DB["Supabase Postgres + RLS\n(Atomic PL/pgSQL RPCs + revision)"]
  API -.->|Optional, Graceful Fallback| Geo["OSM Nominatim Geocode"]
  API -.->|Optional, Cached in DB| Gemini["Gemini API (Stop Tips Only)"]
```

---

## Money & Fairness Logic

### How the Late-Joiner Rule Works
- Dates are evaluated at **day granularity** in the trip's timezone (default `Asia/Kolkata`).
- A member is eligible for an expense iff:
  `date(joined_at) <= expense_date` **AND** (`left_at IS NULL` OR `expense_date <= date(left_at)`).
- **Example (Neha on Day 4):** Aman, Riya, and Karan join on Day 1. Jaipur Hotel (₹9,000, Day 1) and Dinner (₹2,400, Day 2) are split among those three only. When Neha joins on Day 4 (even at 8:00 PM), she is automatically excluded from Days 1–3, and automatically pre-selected for Day 4's Scooter Rental (₹1,200 → ₹300 each across all 4).
- Participant lists are stored as explicit snapshots in `expense_shares`, so future joiners are never retroactively added to older expenses.
- Only a trip `admin` can override eligibility for an earlier/later expense (flagged in UI as `Included by admin`).
- Fixed/pre-booked costs (`is_fixed_cost = true`) count toward balances and budgets even if dated in the future (shown with `Fixed` + `Planned` badges).

### How Deterministic Rounding Works
- All monetary values are stored as integer minor units (`bigint` paise/cents/yen; exponent derived from `Intl.NumberFormat`). Floating-point arithmetic is never used for money.
- For an equal split of `total_minor` across `n` participants:
  - `base = floor(total_minor / n)`
  - `remainder = total_minor - base * n`
  - Participants are sorted deterministically by `sha256(expenseId + memberId)`, and the first `remainder` participants receive `base + 1` minor units.
  - **Invariant:** `sum(shares) === total_minor` always (e.g., ₹1,000.00 among 3 → `33,334 + 33,333 + 33,333 = 100,000` paise).

### How Settlement / Debt Simplification Works
1. Drop all zero-net members (so circular debts like `A → B → C → A` cancel immediately to **0 transfers**).
2. For `<= 16` non-zero members, run a **bitmask dynamic programming** search over zero-sum subsets (`subsetSum[mask] === 0`) to partition the group into the **maximum number of independent zero-sum subgroups** (a subgroup of `k` members needs at most `k - 1` transfers, so `g` independent subgroups reduce the transfer count to `n - g`).
3. Inside each subgroup, greedily match the largest debtor to the largest creditor.
4. For `> 16` members, fall back to plain greedy matching.
5. Recorded `settlement_payments` are subtracted from nets before recomputing `remaining_settlement`, keeping partial settlements accurate.

---

## Concurrency & Sync Approach

- **Row-Level Optimistic Concurrency:** Stops and expenses carry an integer `version` column. Edits/deletes/moves pass `expected_version` into atomic PL/pgSQL functions (`save_expense`, `save_stop`, `move_stop`, `delete_stop`). Stale writes return **HTTP 409** with `{ error: { code: "CONFLICT", details: { latest } } }`, prompting a non-destructive conflict merge dialog.
- **Fractional Route Ordering:** Inserting a stop between two neighbors computes `(prev.position + next.position) / 2`. If the gap drops below `1e-6`, `rebalance_stops()` re-spaces all stops atomically.
- **Live Sync:** Clients poll `GET /api/trips/[id]/revision` every **4 seconds** while the tab is visible (pausing when hidden, refetching immediately on focus) and display a subtle toast when another member changes the trip.

---

## Setup Steps (Local Development)

1. **Clone & Install**
   ```bash
   git clone <your-repo-url>
   cd tripsplit
   npm install
   ```
2. **Configure Environment**
   ```bash
   cp .env.example .env.local
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. (`GEMINI_API_KEY` is optional.)
3. **Initialize Database**
   - Open Supabase Dashboard → **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql), and run it.
4. **Run Locally**
   ```bash
   npm run dev
   ```
5. **Run Quality Checks**
   ```bash
   npm run typecheck
   npm run lint
   npm test
   npm run build
   ```
6. **Run E2E & Concurrency Tests (with Supabase configured)**
   ```bash
   npx playwright install chromium
   npm run test:e2e
   node scripts/concurrency-test.mjs
   npm run screenshots
   ```

---

## Environment Variables

| Variable | Required | Scope | Description |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Server | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server only | Supabase service role key (never exposed to browser) |
| `GEMINI_API_KEY` | No | Server only | Optional Gemini API key for AI stop suggestions |
| `NEXT_PUBLIC_APP_URL` | No | App | Optional canonical app URL |
| `NOMINATIM_USER_AGENT` | No | Server only | Custom User-Agent header for OpenStreetMap Nominatim |

---

## Edge-Case Checklist Mapped to Tests

| Edge Case | Verification |
|---|---|
| Person joins mid-trip not charged earlier | `tests/money.test.ts` (Golden Fixture A: Neha Day 4) & `tests/expenses.test.ts` |
| Person leaves early not charged later | `tests/money.test.ts` (Fixture E) & `tests/people.test.ts` |
| Expense split among only some people | `tests/money.test.ts` (Fixture D) |
| Payer inside split has no self-debt | `tests/money.test.ts` (Fixture A & G) |
| Uneven amounts round to exact total | `tests/money.test.ts` (Fixture B: ₹1000/3, 1p/3, 100p/7, JPY, & 1000-iter property loop) |
| Circular debts simplify | `tests/money.test.ts` (Fixture C: A→B→C→A = 0 transfers & Fixture F) |
| Two people editing at once, no data loss | `scripts/concurrency-test.mjs` + 409 Conflict UI in `expense-sheet.tsx` & `stop-sheet.tsx` |
| New stop between two stops keeps order | `tests/route.test.ts` & `tests/e2e/smoke.spec.ts` |
| Travel mode change saved and shown | `tests/e2e/smoke.spec.ts` & `route-view.tsx` |
| Closing trip freezes data | `app/api/trips/[id]/close/route.ts` + `assertActiveTrip` + `tests/e2e/smoke.spec.ts` |
| Non-admin cannot override rules or close trip | `tests/expenses.test.ts` + `assertAdmin` in `close/route.ts` & `members/[memberId]/route.ts` |
| Invalid exact-split sum rejected | `tests/money.test.ts` & `tests/expenses.test.ts` |
| Deleting expense updates balances immediately | `app/api/trips/[id]/expenses/[expenseId]/route.ts` + `expenses-view.tsx` |

---

## Limitations & Trust Model

- **Friend-Group Recovery Trust Model:** Choosing `"I'm already in this trip"` on `/join` rotates a member's secret bearer token without email/password verification. This is an intentional UX trade-off for trusted friend groups so anyone can switch phones mid-trip without login friction.
- **Geocode & Travel Time Estimates:** Distance and leg durations are computed via haversine formula with detour factors and documented average speeds per mode (`estimate` only).

---

## Deployment on Vercel

1. Push this repository to GitHub (verify `.env.local` is ignored and never committed).
2. Import the repository in **Vercel** (`Framework Preset: Next.js`, `Build Command: npm run build`, `Install Command: npm install`).
3. Set `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and optionally `GEMINI_API_KEY` in Vercel Project Settings → Environment Variables.
4. Ensure `supabase/schema.sql` has been executed in your Supabase project.
5. Deploy and verify `POST /api/demo` (`"Try the live demo"` button) works on the live URL.

---

## Screenshots

Run `npm run screenshots` against your live or local instance (with Supabase configured) to populate `docs/screenshots/`:

- `docs/screenshots/landing.png`
- `docs/screenshots/create.png`
- `docs/screenshots/overview.png`
- `docs/screenshots/route-map.png`
- `docs/screenshots/expenses.png`
- `docs/screenshots/analysis.png`
