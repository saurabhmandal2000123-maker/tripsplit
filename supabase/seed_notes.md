# Supabase Seed & Setup Notes

## Applying the Schema
1. Open your Supabase project dashboard -> **SQL Editor**.
2. Paste the full contents of `supabase/schema.sql` and run it.
3. The script is idempotent and safe to re-run.
4. Notice that **Row Level Security (RLS)** is enabled on all tables with **no public/anon policies**. All reads and writes go exclusively through Next.js API routes using `SUPABASE_SERVICE_ROLE_KEY`.

## Demo Data (No Static Seed Required)
Instead of a static SQL seed that evaluators could accidentally overwrite or corrupt for each other, TripSplit provides a **`POST /api/demo`** endpoint (triggered by **"Try the live demo"** on the landing page).

Each click generates an isolated, fresh copy of the **Rajasthan Trip** sample scenario with dates relative to today:
- **Members:** Aman (admin, Day 1), Riya (Day 1), Karan (Day 1), Neha (late joiner, Day 4)
- **Route:** Delhi -> Jaipur (train) -> Ajmer (cab) -> Pushkar (cab) -> Udaipur (bus), with coordinates for Leaflet map rendering
- **Expenses:** Jaipur hotel booking (Rs 9,000 fixed, Aman, split among Aman/Riya/Karan), Day 2 dinner (Rs 2,400, Riya, split among Aman/Riya/Karan), Day 4 scooter rental (Rs 1,200, Karan, split among all 4), plus sample Day 3 & Day 5 activities
- Logs the visitor in automatically as **Aman (admin)** using a fresh bearer token.
