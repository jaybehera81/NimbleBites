"use client";

import { BellRing, Copy, Recycle, Truck, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { PLATE_COST_INR, type Booking, type Employee } from "@/lib/types";
import { Badge, Button, Modal, cn, inputClass } from "./ui";

type EmailId = "reminder" | "vendor" | "waste";

interface Email {
  to: string;
  subject: string;
  body: string;
}

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

const TABS: { id: EmailId; time: string; label: string; icon: LucideIcon }[] = [
  { id: "reminder", time: "22:00 IST", label: "Supervisor Reminder", icon: BellRing },
  { id: "vendor", time: "23:00 IST", label: "Vendor Headcount", icon: Truck },
  { id: "waste", time: "23:30 IST", label: "Admin Food Waste Report", icon: Recycle },
];

export function EmailPreviewModal({
  open,
  onClose,
  dateKey,
  bookings,
  roster,
  onCopied,
}: {
  open: boolean;
  onClose: () => void;
  dateKey: string;
  bookings: Booking[];
  roster: Employee[];
  onCopied: () => void;
}) {
  const [tab, setTab] = useState<EmailId>("reminder");

  const active = useMemo(() => roster.filter((e) => e.employment_status === "Active"), [roster]);
  const bookedSet = useMemo(() => new Set(bookings.filter((b) => b.booked).map((b) => b.emp_id)), [bookings]);
  const supervisors = useMemo(() => Array.from(new Set(active.map((e) => e.supervisor_email))).sort(), [active]);
  const [supervisor, setSupervisor] = useState<string>(supervisors[0] ?? "");

  const email: Email = useMemo(() => {
    const booked = bookings.filter((b) => b.booked);
    const served = booked.filter((b) => b.served);
    const unavailed = booked.filter((b) => !b.served);

    if (tab === "reminder") {
      const team = active.filter((e) => e.supervisor_email === supervisor);
      const done = team.filter((e) => bookedSet.has(e.emp_id));
      const notBooked = team.filter((e) => !bookedSet.has(e.emp_id));
      return {
        to: supervisor || "(no supervisors)",
        subject: `[NimbleBites] Reminder: meal booking closes at 11:00 PM IST today (${dateKey})`,
        body: [
          `Hi,`,
          ``,
          `This is your 10:00 PM reminder. Meal booking for tonight closes at 11:00 PM IST — after that, bookings are locked.`,
          ``,
          `Your team today:`,
          `  • Active team members : ${team.length}`,
          `  • Booked so far       : ${done.length}`,
          `  • Not yet booked      : ${notBooked.length}`,
          ``,
          notBooked.length ? `Not yet booked:` : `Everyone on your team is booked. Nothing to do!`,
          ...notBooked.map((e) => `  - ${e.emp_id}  ${e.full_name} (${e.shift_type} shift)`),
          ``,
          `Book or cancel here: NimbleBites → Supervisor Booking`,
          ``,
          `— NimbleBites automated mailer`,
        ].join("\n"),
      };
    }

    if (tab === "vendor") {
      return {
        to: "cafeteria.vendor@nimblebite.com",
        subject: `[NimbleBites] Final headcount for ${dateKey}: ${booked.length} plates`,
        body: [
          `Hello Cafeteria Team,`,
          ``,
          `Booking is now closed (11:00 PM IST cutoff). Please prepare the following for tonight's night & mid-shift service:`,
          ``,
          `    TOTAL PLATES: ${booked.length}`,
          ``,
          `Date: ${dateKey}`,
          ``,
          `Thank you,`,
          `— NimbleBites automated mailer`,
        ].join("\n"),
      };
    }

    // Food waste report
    const byDept = new Map<string, { booked: number; unavailed: number }>();
    for (const b of booked) {
      const d = byDept.get(b.department) ?? { booked: 0, unavailed: 0 };
      d.booked++;
      if (!b.served) d.unavailed++;
      byDept.set(b.department, d);
    }
    const deptLines = Array.from(byDept.entries())
      .sort((a, b) => b[1].unavailed - a[1].unavailed)
      .map(
        ([dept, v]) =>
          `  ${dept.padEnd(18)} booked ${String(v.booked).padStart(3)}   unavailed ${String(v.unavailed).padStart(3)}   waste ${inr.format(v.unavailed * PLATE_COST_INR)}`
      );
    const rate = booked.length ? Math.round((unavailed.length / booked.length) * 100) : 0;

    return {
      to: "admin@nimblebite.com",
      subject: `[NimbleBites] Food waste report ${dateKey}: ${unavailed.length} unavailed plates (${inr.format(unavailed.length * PLATE_COST_INR)})`,
      body: [
        `Daily Food Waste Report — ${dateKey}`,
        ``,
        `  Plates booked      : ${booked.length}`,
        `  Plates served      : ${served.length}`,
        `  Did not avail food : ${unavailed.length} (${rate}% of booked)`,
        `  Estimated waste    : ${inr.format(unavailed.length * PLATE_COST_INR)}  (@ ₹${PLATE_COST_INR}/plate)`,
        ``,
        `By department:`,
        ...(deptLines.length ? deptLines : ["  (no bookings today)"]),
        ``,
        unavailed.length ? `Employees who did not avail food:` : `Every booked meal was served. Zero waste today!`,
        ...unavailed.map((b) => `  - ${b.emp_id}  ${b.employee_name}  (${b.department}, sup: ${b.supervisor_email})`),
        ``,
        `— NimbleBites automated mailer`,
      ].join("\n"),
    };
  }, [tab, bookings, active, bookedSet, supervisor, dateKey]);

  const copy = async () => {
    await navigator.clipboard.writeText(`To: ${email.to}\nSubject: ${email.subject}\n\n${email.body}`);
    onCopied();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="Preview Automated Emails"
      subtitle="Generated from live database numbers for today (IST)."
      footer={
        <>
          <Button variant="secondary" icon={Copy} onClick={copy}>
            Copy email
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                tab === t.id ? "border-primary bg-primary-soft/60" : "border-line hover:bg-slate-50"
              )}
            >
              <Icon className={cn("h-5 w-5", tab === t.id ? "text-primary" : "text-slate-400")} />
              <span>
                <span className="block font-mono text-[11px] font-semibold text-slate-500">{t.time}</span>
                <span className="block text-sm font-medium text-zinc-900">{t.label}</span>
              </span>
            </button>
          );
        })}
      </div>

      {tab === "reminder" && supervisors.length > 1 && (
        <div className="mb-3 flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Supervisor</span>
          <select value={supervisor} onChange={(e) => setSupervisor(e.target.value)} className={cn(inputClass, "w-auto")}>
            {supervisors.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <Badge tone="info">1 email per supervisor</Badge>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-line">
        <div className="space-y-1 border-b border-line bg-canvas px-4 py-3 text-xs">
          <p>
            <span className="inline-block w-16 font-semibold text-slate-500">From</span>noreply@nimblebite.com
          </p>
          <p>
            <span className="inline-block w-16 font-semibold text-slate-500">To</span>
            {email.to}
          </p>
          <p>
            <span className="inline-block w-16 font-semibold text-slate-500">Subject</span>
            <span className="font-medium text-zinc-900">{email.subject}</span>
          </p>
        </div>
        <pre className="max-h-[340px] overflow-auto whitespace-pre-wrap bg-white px-4 py-4 font-mono text-[12.5px] leading-relaxed text-zinc-800">
          {email.body}
        </pre>
      </div>
    </Modal>
  );
}
