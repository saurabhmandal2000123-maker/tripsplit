# Engineering Decisions — TripSplit

This file records architectural and product assumptions made autonomously during development.

1. **Direct Supabase Service Role Access in API Routes Only**
   - All Postgres tables have Row Level Security (RLS) enabled with **zero** `anon` or `authenticated` policies.
   - Only Next.js App Router API routes and server components import the Supabase service client (`lib/supabase/server.ts`). The browser never receives the service key and never queries Supabase directly.

2. **Frictionless Member Identity & Trust Model**
   - To avoid login friction during a hackathon/group trip, creating or joining a trip issues a 32-byte random secret bearer token (`tripsplit_token`) returned once and stored in `localStorage` keyed per `tripId`.
   - The server stores only the SHA-256 hex digest (`members.token_hash`). Every API mutation sends `Authorization: Bearer <token>`.
   - **"I'm already in this trip" recovery flow:** On a new device, a returning member can select their existing name and receive a freshly rotated token (invalidating the old device's token). This is an intentional trust trade-off for small friend groups and is documented in the UI and README.

3. **Integer Minor Units for All Money**
   - All monetary values (`amount_minor`, `share_minor`) are stored as Postgres `bigint` and represented in TypeScript as safe integers (minor units such as paise or cents).
   - Minor-unit exponents (e.g. `2` for INR/USD/EUR, `0` for JPY, `3` for KWD/BHD) are derived dynamically from `Intl.NumberFormat(...).resolvedOptions().maximumFractionDigits`.
   - String-to-minor-unit parsing uses strict regex + integer arithmetic; floating-point math is never used on money.

4. **Deterministic Fair Remainder Distribution**
   - For equal splits where `total_minor = base * n + r`, participants are sorted by `sha256(expenseId + memberId)` and the first `r` receive `+1` minor unit. This guarantees deterministic output across client/server and prevents any single member from always absorbing rounding remainders.

5. **Day-Granularity Eligibility in Trip Timezone**
   - Join and leave timestamps (`joined_at`, `left_at`) are converted to `YYYY-MM-DD` strings in `trip.timezone` (default `Asia/Kolkata`) using `date-fns-tz`.
   - A member is eligible for an expense iff `joinDate <= expenseDate` and (`left_at == null` or `expenseDate <= leaveDate`).
   - Pre-booked fixed costs (`is_fixed_cost = true`) can be dated in the future; they display a `Planned` badge and count toward both the budget view and balances immediately, whereas non-fixed expenses dated after today are excluded from active balances until their date arrives.

6. **Leaflet Direct Wrapper vs react-leaflet**
   - Uses `leaflet` directly inside a dynamically imported (`ssr: false`) client component rather than `react-leaflet` to avoid React 19 peer dependency conflicts while keeping full control over markers, polylines (dashed for flights), and popups.

7. **Tailwind v4 + shadcn (`@base-ui/react`)**
   - Scaffolded with Next.js 15 (`15.5.x`), Tailwind CSS v4, and shadcn's `@base-ui/react` primitives.

8. **Atomic Multi-Row Writes via PL/pgSQL RPCs**
   - Expense saves, stop saves/moves/deletes, and revision increments execute inside PostgreSQL `plpgsql` functions (`supabase/schema.sql`) so `trips.revision`, `version` checks, child rows (`expense_shares`), and `activity_log` entries commit atomically or fail with explicit error codes (`CONFLICT` -> HTTP 409).

9. **Creator Join Timestamp**
   - When a trip is created with a `start_date` in the past (e.g., setting up an already-started trip), the creator's `joined_at` is anchored to `start_date 00:00:00` in `trip.timezone` so they are automatically eligible for Day 1 expenses. Members who join via `/join` always receive `joined_at = server now()`.

10. **Shareable Read-Only Report Gate**
    - The shareable read-only report (`/trip/[id]/report?code=<join_code>`) requires the trip's `join_code` in addition to the trip UUID, so anyone with the invite code can inspect the settled report without needing a write token, while UUIDs alone remain unenumerable.
