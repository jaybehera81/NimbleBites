import { formatISTTime } from "./ist";
import { PLATE_COST_INR, type Booking, type Employee } from "./types";

type Cell = { value?: string | number; fontWeight?: "bold"; backgroundColor?: string; color?: string; type?: StringConstructor | NumberConstructor };
type Row = (Cell | null)[];

const HEAD = (value: string): Cell => ({ value, fontWeight: "bold", backgroundColor: "#EDE9FE", color: "#4C1D95" });
const S = (value: string | null | undefined): Cell => ({ value: value ?? "", type: String });
const N = (value: number): Cell => ({ value, type: Number });

async function writer() {
  const mod = await import("write-excel-file/browser");
  return mod.default;
}

/** Admin export: one day's bookings + a summary sheet. */
export async function exportBookingsXlsx(dateKey: string, bookings: Booking[], roster: Employee[], todayKey: string) {
  const shift = new Map(roster.map((e) => [e.emp_id, e.shift_type]));
  const booked = bookings.filter((b) => b.booked);
  const served = booked.filter((b) => b.served).length;
  const isFuture = dateKey > todayKey;
  const unavailed = isFuture ? 0 : booked.length - served;

  const statusOf = (b: Booking) => (b.served ? "Served" : isFuture ? "Booked" : "Did Not Avail Food");

  const bookingRows: Row[] = [
    ["Date", "Emp ID", "Name", "Department", "Shift", "Supervisor", "Status", "Last Updated (IST)"].map(HEAD),
    ...booked
      .slice()
      .sort((a, b) => a.emp_id.localeCompare(b.emp_id))
      .map((b) => [
        S(dateKey),
        S(b.emp_id),
        S(b.employee_name),
        S(b.department),
        S(shift.get(b.emp_id) ?? ""),
        S(b.supervisor_email),
        S(statusOf(b)),
        S(formatISTTime(b.updated_at)),
      ]),
  ];

  // Department breakdown
  const byDept = new Map<string, { booked: number; served: number }>();
  for (const b of booked) {
    const d = byDept.get(b.department) ?? { booked: 0, served: 0 };
    d.booked++;
    if (b.served) d.served++;
    byDept.set(b.department, d);
  }

  const summaryRows: Row[] = [
    [HEAD("Metric"), HEAD("Value")],
    [S("Date"), S(dateKey)],
    [S("Booked"), N(booked.length)],
    [S("Served"), N(served)],
    [S("Did Not Avail Food"), N(unavailed)],
    [S(`Food Waste (₹${PLATE_COST_INR}/plate)`), N(unavailed * PLATE_COST_INR)],
    [null, null],
    [HEAD("Department"), HEAD("Booked"), HEAD("Served"), HEAD("Did Not Avail"), HEAD("Waste (₹)")],
    ...Array.from(byDept.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([dept, v]) => {
        const un = isFuture ? 0 : v.booked - v.served;
        return [S(dept), N(v.booked), N(v.served), N(un), N(un * PLATE_COST_INR)];
      }),
  ];

  const write = await writer();
  await write(
    [
      { sheet: "Bookings", data: bookingRows, stickyRowsCount: 1, columns: [12, 12, 26, 18, 9, 30, 20, 18].map((width) => ({ width })) },
      { sheet: "Summary", data: summaryRows, columns: [28, 14, 12, 14, 12].map((width) => ({ width })) },
    ] as never,
    { worker: false }
  ).toFile(`NimbleBites_Bookings_${dateKey}.xlsx`);
}

/** Admin export: full roster, in the same column layout the importer accepts. */
export async function exportRosterXlsx(roster: Employee[], todayKey: string) {
  const rows: Row[] = [
    ["emp_id", "full_name", "department", "supervisor_email", "shift_type", "employment_status"].map(HEAD),
    ...roster.map((e) => [S(e.emp_id), S(e.full_name), S(e.department), S(e.supervisor_email), S(e.shift_type), S(e.employment_status)]),
  ];
  const write = await writer();
  await write(rows as never, { sheet: "Roster", stickyRowsCount: 1, columns: [12, 26, 18, 30, 12, 18].map((width) => ({ width })) } as never, {
    worker: false,
  }).toFile(`NimbleBites_Roster_${todayKey}.xlsx`);
}
