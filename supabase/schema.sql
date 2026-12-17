-- =====================================================================
-- NimbleBites — Supabase schema
-- Run this whole file once in Supabase Dashboard -> SQL Editor -> New query.
-- It is safe to re-run: every statement is idempotent.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. app_roles : who can use the app and with which role
-- ---------------------------------------------------------------------
create table if not exists public.app_roles (
  id          bigint generated always as identity primary key,
  user_email  text not null unique,
  full_name   text not null,
  role        text not null check (role in ('Admin', 'Supervisor', 'Cafeteria')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 2. employee_roster : night / mid-shift employees eligible for meals
-- ---------------------------------------------------------------------
create table if not exists public.employee_roster (
  emp_id             text primary key,
  full_name          text not null,
  department         text not null,
  supervisor_email   text not null,
  shift_type         text not null default 'Night' check (shift_type in ('Night', 'Mid')),
  employment_status  text not null default 'Active' check (employment_status in ('Active', 'Termed')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index if not exists employee_roster_supervisor_idx
  on public.employee_roster (supervisor_email);

-- ---------------------------------------------------------------------
-- 3. daily_meal_bookings : one row per employee per IST day
-- ---------------------------------------------------------------------
create table if not exists public.daily_meal_bookings (
  id                bigint generated always as identity primary key,
  booking_date_key  date not null,                       -- IST day, YYYY-MM-DD
  emp_id            text not null references public.employee_roster (emp_id)
                      on update cascade on delete cascade,
  employee_name     text not null,
  department        text not null,
  supervisor_email  text not null,
  booked            boolean not null default false,
  served            boolean not null default false,
  updated_at        timestamptz not null default now()
);

-- Required by the app: upsert uses (booking_date_key, emp_id) as conflict target.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'daily_meal_bookings_date_emp_key'
  ) then
    alter table public.daily_meal_bookings
      add constraint daily_meal_bookings_date_emp_key unique (booking_date_key, emp_id);
  end if;
end $$;

create index if not exists daily_meal_bookings_date_idx
  on public.daily_meal_bookings (booking_date_key);

-- Keep updated_at fresh on every update
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_roster_touch on public.employee_roster;
create trigger trg_roster_touch before update on public.employee_roster
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_bookings_touch on public.daily_meal_bookings;
create trigger trg_bookings_touch before update on public.daily_meal_bookings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- 4. Row Level Security
-- ---------------------------------------------------------------------
-- DEMO MODE: the app uses a password-less persona switcher, so every
-- request arrives as the "anon" role. These policies let anon read/write.
-- Before going to production, switch to Supabase Auth and replace these
-- with policies based on auth.jwt() ->> 'email' joined to app_roles.
alter table public.app_roles           enable row level security;
alter table public.employee_roster     enable row level security;
alter table public.daily_meal_bookings enable row level security;

drop policy if exists "demo_anon_all" on public.app_roles;
create policy "demo_anon_all" on public.app_roles
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "demo_anon_all" on public.employee_roster;
create policy "demo_anon_all" on public.employee_roster
  for all to anon, authenticated using (true) with check (true);

drop policy if exists "demo_anon_all" on public.daily_meal_bookings;
create policy "demo_anon_all" on public.daily_meal_bookings
  for all to anon, authenticated using (true) with check (true);

-- ---------------------------------------------------------------------
-- 5. employee_leaves : leave tracker (also in leaves.sql)
-- ---------------------------------------------------------------------
create table if not exists public.employee_leaves (
  id                bigint generated always as identity primary key,
  emp_id            text not null references public.employee_roster (emp_id)
                      on update cascade on delete cascade,
  employee_name     text not null,
  supervisor_email  text not null,
  leave_date        date not null,            -- IST day, YYYY-MM-DD
  created_at        timestamptz not null default now(),
  constraint employee_leaves_emp_date_key unique (emp_id, leave_date)
);

create index if not exists employee_leaves_date_idx
  on public.employee_leaves (leave_date);

-- DEMO MODE policy (same as the other tables; see schema.sql)
alter table public.employee_leaves enable row level security;
drop policy if exists "demo_anon_all" on public.employee_leaves;
create policy "demo_anon_all" on public.employee_leaves
  for all to anon, authenticated using (true) with check (true);
