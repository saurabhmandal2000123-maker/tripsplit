-- TripSplit Postgres Schema (Supabase)
-- Run this entire script in the Supabase SQL Editor. It is idempotent.

create extension if not exists pgcrypto;

-- 1. Tables

create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120),
  origin_name text not null check (char_length(origin_name) between 1 and 120),
  destination_name text not null check (char_length(destination_name) between 1 and 120),
  start_date date not null,
  end_date date not null,
  base_currency text not null default 'INR' check (char_length(base_currency) = 3),
  join_code text not null unique,
  timezone text not null default 'Asia/Kolkata',
  status text not null default 'active' check (status in ('active', 'closed')),
  closed_at timestamptz null,
  revision bigint not null default 0,
  budget_minor bigint null check (budget_minor is null or budget_minor > 0),
  category_budgets jsonb null,
  created_at timestamptz not null default now(),
  check (end_date >= start_date)
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  role text not null default 'member' check (role in ('admin', 'member')),
  token_hash text not null,
  joined_at timestamptz not null default now(),
  left_at timestamptz null,
  upi_id text null check (upi_id is null or char_length(upi_id) <= 100),
  color text not null default '#12106B',
  created_at timestamptz not null default now()
);

create index if not exists idx_members_trip_id on public.members(trip_id);
create index if not exists idx_members_token_hash on public.members(token_hash);

create table if not exists public.stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  kind text not null check (kind in ('origin', 'stop', 'destination')),
  name text not null check (char_length(name) between 1 and 160),
  lat double precision null,
  lng double precision null,
  position double precision not null,
  arrival_at timestamptz null,
  departure_at timestamptz null,
  stay_minutes int null check (stay_minutes is null or stay_minutes >= 0),
  notes text not null default '' check (char_length(notes) <= 1000),
  mode_to_next text null check (mode_to_next is null or mode_to_next in ('car', 'bus', 'train', 'flight', 'bike', 'walk')),
  version int not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid null references public.members(id) on delete set null
);

create index if not exists idx_stops_trip_position on public.stops(trip_id, position);

create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 160),
  amount_minor bigint not null check (amount_minor > 0),
  category text not null check (category in ('stay', 'food', 'transport', 'activities', 'shopping', 'other')),
  expense_date date not null,
  payer_id uuid not null references public.members(id) on delete restrict,
  split_type text not null check (split_type in ('equal', 'exact')),
  is_fixed_cost boolean not null default false,
  notes text not null default '' check (char_length(notes) <= 1000),
  receipt_url text null check (receipt_url is null or char_length(receipt_url) <= 500),
  created_by uuid not null references public.members(id) on delete restrict,
  version int not null default 1,
  deleted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_expenses_trip_date on public.expenses(trip_id, expense_date) where deleted_at is null;

create table if not exists public.expense_shares (
  expense_id uuid not null references public.expenses(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete restrict,
  share_minor bigint not null check (share_minor >= 0),
  admin_override boolean not null default false,
  primary key (expense_id, member_id)
);

create table if not exists public.settlement_payments (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  from_member uuid not null references public.members(id) on delete restrict,
  to_member uuid not null references public.members(id) on delete restrict,
  amount_minor bigint not null check (amount_minor > 0),
  marked_paid_at timestamptz not null default now(),
  check (from_member <> to_member)
);

create index if not exists idx_settlement_payments_trip on public.settlement_payments(trip_id);

create table if not exists public.activity_log (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  member_id uuid null references public.members(id) on delete set null,
  action text not null,
  summary text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_log_trip_created on public.activity_log(trip_id, created_at desc);

create table if not exists public.stop_suggestions (
  stop_id uuid primary key references public.stops(id) on delete cascade,
  content jsonb not null,
  created_at timestamptz not null default now()
);

-- 2. Row Level Security (RLS enabled with NO anon/public policies)
-- All database access goes through Next.js API routes using SUPABASE_SERVICE_ROLE_KEY.

alter table public.trips enable row level security;
alter table public.members enable row level security;
alter table public.stops enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.settlement_payments enable row level security;
alter table public.activity_log enable row level security;
alter table public.stop_suggestions enable row level security;

-- 3. Atomic PL/pgSQL Functions (optimistic concurrency + revision bump + activity_log)

create or replace function public.rebalance_stops(p_trip_id uuid)
returns void
language plpgsql
security definer
as $$
declare
  rec record;
  idx int := 0;
begin
  for rec in
    select id from public.stops
    where trip_id = p_trip_id
    order by
      case kind when 'origin' then 0 when 'stop' then 1 else 2 end,
      position asc,
      id asc
  loop
    idx := idx + 1;
    update public.stops
    set position = idx * 1000.0
    where id = rec.id;
  end loop;
end;
$$;

create or replace function public.save_expense(p_payload jsonb, p_expected_version int default null)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_id uuid;
  v_trip_id uuid;
  v_actor_id uuid;
  v_expense_row public.expenses%rowtype;
  v_new_revision bigint;
  v_share jsonb;
  v_action text;
  v_summary text;
begin
  v_id := nullif(p_payload->>'id', '')::uuid;
  v_trip_id := (p_payload->>'trip_id')::uuid;
  v_actor_id := (p_payload->>'actor_id')::uuid;

  if p_expected_version is null then
    v_id := coalesce(v_id, gen_random_uuid());
    insert into public.expenses (
      id, trip_id, title, amount_minor, category, expense_date,
      payer_id, split_type, is_fixed_cost, notes, receipt_url, created_by
    ) values (
      v_id,
      v_trip_id,
      p_payload->>'title',
      (p_payload->>'amount_minor')::bigint,
      p_payload->>'category',
      (p_payload->>'expense_date')::date,
      (p_payload->>'payer_id')::uuid,
      p_payload->>'split_type',
      coalesce((p_payload->>'is_fixed_cost')::boolean, false),
      coalesce(p_payload->>'notes', ''),
      nullif(p_payload->>'receipt_url', ''),
      v_actor_id
    )
    returning * into v_expense_row;

    v_action := 'expense_created';
    v_summary := coalesce(p_payload->>'summary', 'Added expense ' || (p_payload->>'title'));
  else
    update public.expenses
    set
      title = p_payload->>'title',
      amount_minor = (p_payload->>'amount_minor')::bigint,
      category = p_payload->>'category',
      expense_date = (p_payload->>'expense_date')::date,
      payer_id = (p_payload->>'payer_id')::uuid,
      split_type = p_payload->>'split_type',
      is_fixed_cost = coalesce((p_payload->>'is_fixed_cost')::boolean, false),
      notes = coalesce(p_payload->>'notes', ''),
      receipt_url = nullif(p_payload->>'receipt_url', ''),
      version = version + 1,
      updated_at = now()
    where id = v_id
      and trip_id = v_trip_id
      and deleted_at is null
      and (p_expected_version is null or version = p_expected_version)
    returning * into v_expense_row;

    if not found then
      raise exception 'CONFLICT:version_mismatch';
    end if;

    delete from public.expense_shares where expense_id = v_id;

    v_action := 'expense_updated';
    v_summary := coalesce(p_payload->>'summary', 'Updated expense ' || (p_payload->>'title'));
  end if;

  for v_share in select * from jsonb_array_elements(p_payload->'shares')
  loop
    insert into public.expense_shares (expense_id, member_id, share_minor, admin_override)
    values (
      v_id,
      (v_share->>'member_id')::uuid,
      (v_share->>'share_minor')::bigint,
      coalesce((v_share->>'admin_override')::boolean, false)
    );
  end loop;

  update public.trips
  set revision = revision + 1
  where id = v_trip_id
  returning revision into v_new_revision;

  insert into public.activity_log (trip_id, member_id, action, summary, payload)
  values (
    v_trip_id,
    v_actor_id,
    v_action,
    v_summary,
    jsonb_build_object('expense_id', v_id, 'title', v_expense_row.title, 'amount_minor', v_expense_row.amount_minor)
  );

  return jsonb_build_object(
    'expense', to_jsonb(v_expense_row),
    'revision', v_new_revision
  );
end;
$$;

create or replace function public.delete_expense(
  p_trip_id uuid,
  p_expense_id uuid,
  p_actor_id uuid,
  p_expected_version int,
  p_restore boolean default false
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_expense_row public.expenses%rowtype;
  v_new_revision bigint;
begin
  if p_restore then
    update public.expenses
    set deleted_at = null, version = version + 1, updated_at = now()
    where id = p_expense_id
      and trip_id = p_trip_id
      and deleted_at is not null
      and (p_expected_version is null or version = p_expected_version)
    returning * into v_expense_row;
  else
    update public.expenses
    set deleted_at = now(), version = version + 1, updated_at = now()
    where id = p_expense_id
      and trip_id = p_trip_id
      and deleted_at is null
      and (p_expected_version is null or version = p_expected_version)
    returning * into v_expense_row;
  end if;

  if not found then
    raise exception 'CONFLICT:version_mismatch';
  end if;

  update public.trips
  set revision = revision + 1
  where id = p_trip_id
  returning revision into v_new_revision;

  insert into public.activity_log (trip_id, member_id, action, summary, payload)
  values (
    p_trip_id,
    p_actor_id,
    case when p_restore then 'expense_restored' else 'expense_deleted' end,
    case when p_restore then 'Restored expense ' || v_expense_row.title else 'Deleted expense ' || v_expense_row.title end,
    jsonb_build_object('expense_id', p_expense_id, 'title', v_expense_row.title, 'version', v_expense_row.version)
  );

  return jsonb_build_object(
    'expense', to_jsonb(v_expense_row),
    'revision', v_new_revision
  );
end;
$$;

create or replace function public.save_stop(p_payload jsonb, p_expected_version int default null)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_id uuid;
  v_trip_id uuid;
  v_actor_id uuid;
  v_stop_row public.stops%rowtype;
  v_new_revision bigint;
  v_action text;
  v_summary text;
begin
  v_id := nullif(p_payload->>'id', '')::uuid;
  v_trip_id := (p_payload->>'trip_id')::uuid;
  v_actor_id := nullif(p_payload->>'actor_id', '')::uuid;

  if p_expected_version is null then
    v_id := coalesce(v_id, gen_random_uuid());
    insert into public.stops (
      id, trip_id, kind, name, lat, lng, position,
      arrival_at, departure_at, stay_minutes, notes, mode_to_next, updated_by
    ) values (
      v_id,
      v_trip_id,
      coalesce(p_payload->>'kind', 'stop'),
      p_payload->>'name',
      (p_payload->>'lat')::double precision,
      (p_payload->>'lng')::double precision,
      (p_payload->>'position')::double precision,
      nullif(p_payload->>'arrival_at', '')::timestamptz,
      nullif(p_payload->>'departure_at', '')::timestamptz,
      nullif(p_payload->>'stay_minutes', '')::int,
      coalesce(p_payload->>'notes', ''),
      nullif(p_payload->>'mode_to_next', ''),
      v_actor_id
    )
    returning * into v_stop_row;

    if nullif(p_payload->>'prev_stop_id', '') is not null and p_payload ? 'prev_mode_to_next' then
      update public.stops
      set mode_to_next = nullif(p_payload->>'prev_mode_to_next', ''),
          version = version + 1,
          updated_at = now(),
          updated_by = v_actor_id
      where id = (p_payload->>'prev_stop_id')::uuid
        and trip_id = v_trip_id;
    end if;

    if coalesce((p_payload->>'needs_rebalance')::boolean, false) then
      perform public.rebalance_stops(v_trip_id);
      select * into v_stop_row from public.stops where id = v_id;
    end if;

    v_action := 'stop_added';
    v_summary := coalesce(p_payload->>'summary', 'Added stop ' || v_stop_row.name);
  else
    update public.stops
    set
      name = coalesce(p_payload->>'name', name),
      lat = case when p_payload ? 'lat' then (p_payload->>'lat')::double precision else lat end,
      lng = case when p_payload ? 'lng' then (p_payload->>'lng')::double precision else lng end,
      arrival_at = case when p_payload ? 'arrival_at' then nullif(p_payload->>'arrival_at', '')::timestamptz else arrival_at end,
      departure_at = case when p_payload ? 'departure_at' then nullif(p_payload->>'departure_at', '')::timestamptz else departure_at end,
      stay_minutes = case when p_payload ? 'stay_minutes' then nullif(p_payload->>'stay_minutes', '')::int else stay_minutes end,
      notes = case when p_payload ? 'notes' then coalesce(p_payload->>'notes', '') else notes end,
      mode_to_next = case when p_payload ? 'mode_to_next' then nullif(p_payload->>'mode_to_next', '') else mode_to_next end,
      version = version + 1,
      updated_at = now(),
      updated_by = v_actor_id
    where id = v_id
      and trip_id = v_trip_id
      and (p_expected_version is null or version = p_expected_version)
    returning * into v_stop_row;

    if not found then
      raise exception 'CONFLICT:version_mismatch';
    end if;

    v_action := 'stop_updated';
    v_summary := coalesce(p_payload->>'summary', 'Updated stop ' || v_stop_row.name);
  end if;

  update public.trips
  set revision = revision + 1
  where id = v_trip_id
  returning revision into v_new_revision;

  insert into public.activity_log (trip_id, member_id, action, summary, payload)
  values (
    v_trip_id,
    v_actor_id,
    v_action,
    v_summary,
    jsonb_build_object('stop_id', v_id, 'name', v_stop_row.name, 'mode_to_next', v_stop_row.mode_to_next)
  );

  return jsonb_build_object(
    'stop', to_jsonb(v_stop_row),
    'revision', v_new_revision
  );
end;
$$;

create or replace function public.move_stop(
  p_trip_id uuid,
  p_stop_id uuid,
  p_new_position double precision,
  p_expected_version int,
  p_actor_id uuid,
  p_needs_rebalance boolean default false
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_stop_row public.stops%rowtype;
  v_new_revision bigint;
begin
  update public.stops
  set
    position = p_new_position,
    version = version + 1,
    updated_at = now(),
    updated_by = p_actor_id
  where id = p_stop_id
    and trip_id = p_trip_id
    and kind = 'stop'
    and (p_expected_version is null or version = p_expected_version)
  returning * into v_stop_row;

  if not found then
    raise exception 'CONFLICT:version_mismatch';
  end if;

  if p_needs_rebalance then
    perform public.rebalance_stops(p_trip_id);
    select * into v_stop_row from public.stops where id = p_stop_id;
  end if;

  update public.trips
  set revision = revision + 1
  where id = p_trip_id
  returning revision into v_new_revision;

  insert into public.activity_log (trip_id, member_id, action, summary, payload)
  values (
    p_trip_id,
    p_actor_id,
    'stop_moved',
    'Reordered stop ' || v_stop_row.name,
    jsonb_build_object('stop_id', p_stop_id, 'position', v_stop_row.position)
  );

  return jsonb_build_object(
    'stop', to_jsonb(v_stop_row),
    'revision', v_new_revision
  );
end;
$$;

create or replace function public.delete_stop(
  p_trip_id uuid,
  p_stop_id uuid,
  p_expected_version int,
  p_actor_id uuid
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_stop_row public.stops%rowtype;
  v_new_revision bigint;
begin
  delete from public.stops
  where id = p_stop_id
    and trip_id = p_trip_id
    and kind = 'stop'
    and (p_expected_version is null or version = p_expected_version)
  returning * into v_stop_row;

  if not found then
    raise exception 'CONFLICT:version_mismatch';
  end if;

  update public.trips
  set revision = revision + 1
  where id = p_trip_id
  returning revision into v_new_revision;

  insert into public.activity_log (trip_id, member_id, action, summary, payload)
  values (
    p_trip_id,
    p_actor_id,
    'stop_deleted',
    'Removed stop ' || v_stop_row.name,
    jsonb_build_object('stop_id', p_stop_id, 'name', v_stop_row.name)
  );

  return jsonb_build_object(
    'deleted_id', p_stop_id,
    'revision', v_new_revision
  );
end;
$$;

-- 4. Explicit Grants for Supabase service_role (server-side access only)
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

