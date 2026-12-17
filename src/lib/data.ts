import { supabase } from "./supabase";
import type { AppRole, Booking, Employee, EmploymentStatus, Leave } from "./types";

const PAGE = 1000; // PostgREST default max rows per request

/** Fetch every row of a query, paging past the 1000-row limit. */
async function fetchAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < PAGE) break;
  }
  return out;
}

const EMP_COLS = "emp_id, full_name, department, supervisor_email, shift_type, employment_status";
const BOOK_COLS =
  "id, booking_date_key, emp_id, employee_name, department, supervisor_email, booked, served, updated_at";

// ---------------------------------------------------------------- roles
export async function fetchAppRoles(): Promise<AppRole[]> {
  const { data, error } = await supabase()
    .from("app_roles")
    .select("id, user_email, full_name, role")
    .order("role")
    .order("full_name");
  if (error) throw error;
  return (data ?? []) as AppRole[];
}

// --------------------------------------------------------------- roster
export async function fetchRoster(opts: { supervisorEmail?: string; activeOnly?: boolean } = {}) {
  return fetchAll<Employee>((from, to) => {
    let q = supabase().from("employee_roster").select(EMP_COLS).order("emp_id").range(from, to);
    if (opts.supervisorEmail) q = q.eq("supervisor_email", opts.supervisorEmail);
    if (opts.activeOnly) q = q.eq("employment_status", "Active");
    return q as unknown as PromiseLike<{ data: Employee[] | null; error: unknown }>;
  });
}

export async function upsertEmployee(emp: Employee, todayKey: string): Promise<Employee> {
  const { data, error } = await supabase()
    .from("employee_roster")
    .upsert(emp, { onConflict: "emp_id" })
    .select(EMP_COLS)
    .single();
  if (error) throw error;

  // Keep today's denormalised booking row in sync after a reassignment / rename.
  await supabase()
    .from("daily_meal_bookings")
    .update({
      employee_name: emp.full_name,
      department: emp.department,
      supervisor_email: emp.supervisor_email,
    })
    .eq("booking_date_key", todayKey)
    .eq("emp_id", emp.emp_id);

  return data as Employee;
}

export async function setEmploymentStatus(empId: string, status: EmploymentStatus): Promise<Employee> {
  const { data, error } = await supabase()
    .from("employee_roster")
    .update({ employment_status: status })
    .eq("emp_id", empId)
    .select(EMP_COLS)
    .single();
  if (error) throw error;
  return data as Employee;
}

/** Bulk upsert in chunks; reports progress as rows are written. */
export async function upsertEmployeesBulk(
  rows: Employee[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const CHUNK = 500;
  let done = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const { error } = await supabase().from("employee_roster").upsert(slice, { onConflict: "emp_id" });
    if (error) throw error;
    done += slice.length;
    onProgress?.(done, rows.length);
  }
  return done;
}

export async function upsertAppRolesBulk(
  rows: AppRole[],
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const CHUNK = 500;
  let done = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const slice = rows.slice(i, i + CHUNK);
    const { error } = await supabase().from("app_roles").upsert(slice, { onConflict: "user_email" });
    if (error) throw error;
    done += slice.length;
    onProgress?.(done, rows.length);
  }
  return done;
}

// ------------------------------------------------------------- bookings
export async function fetchBookings(dateKey: string, opts: { supervisorEmail?: string } = {}) {
  return fetchAll<Booking>((from, to) => {
    let q = supabase()
      .from("daily_meal_bookings")
      .select(BOOK_COLS)
      .eq("booking_date_key", dateKey)
      .order("emp_id")
      .range(from, to);
    if (opts.supervisorEmail) q = q.eq("supervisor_email", opts.supervisorEmail);
    return q as unknown as PromiseLike<{ data: Booking[] | null; error: unknown }>;
  });
}

/** Book (true) or cancel (false) today's meal. `served` is never overwritten. */
export async function setBooking(emp: Employee, dateKey: string, booked: boolean): Promise<Booking> {
  if (booked && (await isOnLeave(emp.emp_id, dateKey))) {
    throw new Error(`${emp.full_name} is on leave on ${dateKey}.`);
  }
  const { data, error } = await supabase()
    .from("daily_meal_bookings")
    .upsert(
      {
        booking_date_key: dateKey,
        emp_id: emp.emp_id,
        employee_name: emp.full_name,
        department: emp.department,
        supervisor_email: emp.supervisor_email,
        booked,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "booking_date_key,emp_id" }
    )
    .select(BOOK_COLS)
    .single();
  if (error) throw error;
  return data as Booking;
}

export type ServeOutcome = "success" | "termed" | "not_booked" | "already_served";

export interface ServeResult {
  outcome: ServeOutcome;
  message: string;
  employee?: Employee;
  booking?: Booking;
}

/** Cafeteria counter validation + mark served. */
export async function serveMeal(rawEmpId: string, dateKey: string): Promise<ServeResult> {
  const id = rawEmpId.trim();
  const db = supabase();

  // 1. Employee must exist and be Active (exact match, then upper-case fallback)
  let emp: Employee | null = null;
  for (const candidate of Array.from(new Set([id, id.toUpperCase()]))) {
    const { data, error } = await db.from("employee_roster").select(EMP_COLS).eq("emp_id", candidate).maybeSingle();
    if (error) throw error;
    if (data) {
      emp = data as Employee;
      break;
    }
  }
  if (!emp || emp.employment_status !== "Active") {
    return { outcome: "termed", message: "Blocked: Employee is Termed or inactive", employee: emp ?? undefined };
  }

  // 2. Must have an active booking today
  const { data: booking, error: bErr } = await db
    .from("daily_meal_bookings")
    .select(BOOK_COLS)
    .eq("booking_date_key", dateKey)
    .eq("emp_id", emp.emp_id)
    .maybeSingle();
  if (bErr) throw bErr;
  if (!booking || !booking.booked) {
    return { outcome: "not_booked", message: "Blocked: No meal booked for today", employee: emp };
  }

  // 3. Must not already be served
  if (booking.served) {
    return { outcome: "already_served", message: "Blocked: Meal already served today", employee: emp };
  }

  // 4. Mark served — guarded on served=false so two counters can't double-serve
  const { data: updated, error: uErr } = await db
    .from("daily_meal_bookings")
    .update({ served: true, updated_at: new Date().toISOString() })
    .eq("booking_date_key", dateKey)
    .eq("emp_id", emp.emp_id)
    .eq("booked", true)
    .eq("served", false)
    .select(BOOK_COLS);
  if (uErr) throw uErr;
  if (!updated || updated.length === 0) {
    return { outcome: "already_served", message: "Blocked: Meal already served today", employee: emp };
  }
  return { outcome: "success", message: "Meal marked Served!", employee: emp, booking: updated[0] as Booking };
}

/** Look up a signed-in user by email (case-insensitive). */
export async function findAppUser(email: string): Promise<AppRole | null> {
  const clean = email.trim().replace(/[%_\\]/g, (c) => "\\" + c);
  const { data, error } = await supabase()
    .from("app_roles")
    .select("id, user_email, full_name, role")
    .ilike("user_email", clean)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as AppRole) ?? null;
}

// --------------------------------------------------------------- leaves
const LEAVE_COLS = "id, emp_id, employee_name, supervisor_email, leave_date";

/** True when the employee_leaves table hasn't been created yet. */
export function isMissingTable(e: unknown): boolean {
  const code = (e as { code?: string })?.code;
  return code === "PGRST205" || code === "42P01";
}

export async function fetchLeaves(fromKey: string, toKey: string, opts: { supervisorEmail?: string } = {}) {
  return fetchAll<Leave>((from, to) => {
    let q = supabase()
      .from("employee_leaves")
      .select(LEAVE_COLS)
      .gte("leave_date", fromKey)
      .lte("leave_date", toKey)
      .order("leave_date")
      .range(from, to);
    if (opts.supervisorEmail) q = q.eq("supervisor_email", opts.supervisorEmail);
    return q as unknown as PromiseLike<{ data: Leave[] | null; error: unknown }>;
  });
}

export async function isOnLeave(empId: string, dateKey: string): Promise<boolean> {
  const { data, error } = await supabase()
    .from("employee_leaves")
    .select("id")
    .eq("emp_id", empId)
    .eq("leave_date", dateKey)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return false;
    throw error;
  }
  return !!data;
}

/**
 * Save leaves, then cancel any not-yet-served bookings on those days.
 * Returns how many bookings were cancelled.
 */
export async function importLeaves(rows: Leave[]): Promise<{ saved: number; cancelled: number }> {
  const db = supabase();
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await db.from("employee_leaves").upsert(rows.slice(i, i + 500), { onConflict: "emp_id,leave_date" });
    if (error) throw error;
  }
  const byDate = new Map<string, string[]>();
  rows.forEach((r) => byDate.set(r.leave_date, [...(byDate.get(r.leave_date) ?? []), r.emp_id]));
  let cancelled = 0;
  for (const [date, ids] of Array.from(byDate.entries())) {
    const { data, error } = await db
      .from("daily_meal_bookings")
      .update({ booked: false, updated_at: new Date().toISOString() })
      .eq("booking_date_key", date)
      .in("emp_id", ids)
      .eq("booked", true)
      .eq("served", false)
      .select("id");
    if (error) throw error;
    cancelled += data?.length ?? 0;
  }
  return { saved: rows.length, cancelled };
}

export async function deleteLeave(empId: string, dateKey: string): Promise<void> {
  const { error } = await supabase().from("employee_leaves").delete().eq("emp_id", empId).eq("leave_date", dateKey);
  if (error) throw error;
}
