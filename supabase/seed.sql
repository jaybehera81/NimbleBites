-- =====================================================================
-- NimbleBites — demo seed data (run AFTER schema.sql)
-- Safe to re-run: uses upserts.
-- =====================================================================

-- Personas used by the sidebar Demo Persona Switcher
insert into public.app_roles (user_email, full_name, role) values
  ('admin@nimblebite.com',   'Aarav Admin',      'Admin'),
  ('sup.rcm@nimblebite.com', 'Riya (RCM Lead)',  'Supervisor'),
  ('sup.ops@nimblebite.com', 'Omkar (Ops Lead)', 'Supervisor'),
  ('cafe@nimblebite.com',    'Cafeteria Desk',   'Cafeteria')
on conflict (user_email) do update
  set full_name = excluded.full_name, role = excluded.role;

-- Employee roster
insert into public.employee_roster
  (emp_id, full_name, department, supervisor_email, shift_type, employment_status) values
  ('NB1001', 'Ananya Sharma',   'RCM',        'sup.rcm@nimblebite.com', 'Night', 'Active'),
  ('NB1002', 'Rahul Verma',     'RCM',        'sup.rcm@nimblebite.com', 'Night', 'Active'),
  ('NB1003', 'Sneha Iyer',      'RCM',        'sup.rcm@nimblebite.com', 'Mid',   'Active'),
  ('NB1004', 'Karan Mehta',     'RCM',        'sup.rcm@nimblebite.com', 'Night', 'Active'),
  ('NB1005', 'Pooja Nair',      'RCM',        'sup.rcm@nimblebite.com', 'Mid',   'Termed'),
  ('NB1006', 'Vikram Singh',    'RCM',        'sup.rcm@nimblebite.com', 'Night', 'Active'),
  ('NB2001', 'Arjun Reddy',     'Operations', 'sup.ops@nimblebite.com', 'Night', 'Active'),
  ('NB2002', 'Meera Pillai',    'Operations', 'sup.ops@nimblebite.com', 'Night', 'Active'),
  ('NB2003', 'Siddharth Rao',   'Operations', 'sup.ops@nimblebite.com', 'Mid',   'Active'),
  ('NB2004', 'Divya Kulkarni',  'Operations', 'sup.ops@nimblebite.com', 'Night', 'Active'),
  ('NB2005', 'Imran Khan',      'Operations', 'sup.ops@nimblebite.com', 'Mid',   'Active'),
  ('NB2006', 'Neha Gupta',      'Operations', 'sup.ops@nimblebite.com', 'Night', 'Termed')
on conflict (emp_id) do update set
  full_name = excluded.full_name,
  department = excluded.department,
  supervisor_email = excluded.supervisor_email,
  shift_type = excluded.shift_type,
  employment_status = excluded.employment_status;

-- Optional: some bookings for TODAY (IST) so the dashboard has data on first open
insert into public.daily_meal_bookings
  (booking_date_key, emp_id, employee_name, department, supervisor_email, booked, served)
select (now() at time zone 'Asia/Kolkata')::date, r.emp_id, r.full_name, r.department,
       r.supervisor_email, true, r.emp_id in ('NB1001', 'NB2001', 'NB2002')
from public.employee_roster r
where r.emp_id in ('NB1001', 'NB1002', 'NB1003', 'NB2001', 'NB2002', 'NB2003', 'NB2004')
on conflict (booking_date_key, emp_id) do update
  set booked = excluded.booked, served = excluded.served;
