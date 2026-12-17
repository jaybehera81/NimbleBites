-- =====================================================================
-- NimbleBites — Leave tracker table
-- Run once in Supabase Dashboard -> SQL Editor -> New query. Safe to re-run.
-- =====================================================================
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
