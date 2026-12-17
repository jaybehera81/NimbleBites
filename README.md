# NimbleBites

Office night & mid-shift cafeteria meal automation and food-waste reduction.
Next.js 15 (App Router) · TypeScript · Tailwind CSS · Supabase · lucide-react.

## 1. Create the database in Supabase

1. Open your Supabase project → **SQL Editor** → **New query**.
2. Paste and run [`supabase/schema.sql`](supabase/schema.sql). It creates
   `app_roles`, `employee_roster` and `daily_meal_bookings`, plus the unique
   key `(booking_date_key, emp_id)` the app needs, `updated_at` triggers and
   demo RLS policies. It is safe to re-run on tables that already exist.
3. Run [`supabase/seed.sql`](supabase/seed.sql) for the four demo personas,
   12 employees and a few bookings for today (IST).

You can skip step 3 and use **Admin Roster → Import from Excel** instead.

## 2. Configure and run

```powershell
Copy-Item .env.local.example .env.local   # then fill in URL + anon key (Project Settings → API)
npm install
npm run dev
```

Open http://localhost:3000.

## Excel / CSV import (Admin only)

Admin Roster → **Import from Excel** accepts `.xlsx` or `.csv` (max 5 MB, 10,000 rows):

| Mode | Columns |
|---|---|
| Employee Roster | `emp_id, full_name, department, supervisor_email, shift_type, employment_status` (shift defaults to Night, status to Active) |
| App Users & Roles | `user_email, full_name, role` (Admin / Supervisor / Cafeteria) |

Headers are matched loosely (`Employee ID`, `Emp Id`, `Shift`, `Status`, …). Every row is
validated and previewed before anything is written. Existing IDs/emails are updated, new
ones inserted, and rows with errors are skipped. Imported app users can sign
in straight away. Download a template from inside the dialog.

## Leave tracker

Run [`supabase/leaves.sql`](supabase/leaves.sql) once to create `employee_leaves`.
On **Supervisor Booking → Import leave**, upload `.xlsx`/`.csv` with `emp_id, emp_name, leave_date`
(one row per day, today to 7 days ahead). Leave days show **On leave**, can't be booked, and
any unserved booking on those days is cancelled. Click × on the badge to remove a leave.

## Sign-in and roles

Users sign in with their work email, which must exist in `app_roles`. Each user only
sees the tabs for their role; there is no role switching.

| Role | Tabs |
|---|---|
| Admin | Admin Roster (import + export), Supervisor Booking (all teams, can book after cutoff), Dashboard (Food Waste, Excel export), Cafeteria Counter |
| Supervisor | Supervisor Booking (own team, select-all, today or up to 7 days ahead, leave import; today locks at 11:00 PM IST), Dashboard (own team, no Food Waste) |
| Cafeteria | Cafeteria Counter, Dashboard (all bookings, no Food Waste) |

Add real users with **Admin Roster → Import from Excel → App Users & Roles**.

## Security note (before production)

Sign-in checks the email only (no password), so every request goes to Supabase as
`anon`, and the RLS policies in `schema.sql` allow anon full access. Role rules
(including "only Admin can import") are enforced in the UI only. For production, add
Supabase Auth and replace the `demo_anon_all` policies with policies that look up
`auth.jwt() ->> 'email'` in `app_roles`.
