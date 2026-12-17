export type Role = "Admin" | "Supervisor" | "Cafeteria";
export type ShiftType = "Night" | "Mid";
export type EmploymentStatus = "Active" | "Termed";

export interface AppRole {
  id?: number;
  user_email: string;
  full_name: string;
  role: Role;
}

export interface Employee {
  emp_id: string;
  full_name: string;
  department: string;
  supervisor_email: string;
  shift_type: ShiftType;
  employment_status: EmploymentStatus;
}

export interface Booking {
  id?: number;
  booking_date_key: string;
  emp_id: string;
  employee_name: string;
  department: string;
  supervisor_email: string;
  booked: boolean;
  served: boolean;
  updated_at?: string;
}

export const ROLES: Role[] = ["Admin", "Supervisor", "Cafeteria"];
export const SHIFTS: ShiftType[] = ["Night", "Mid"];

/** Cost charged per booked-but-unavailed plate (₹). */
export const PLATE_COST_INR = 120;

export interface Leave {
  id?: number;
  emp_id: string;
  employee_name: string;
  supervisor_email: string;
  leave_date: string; // YYYY-MM-DD
}
