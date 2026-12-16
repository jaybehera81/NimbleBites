"use client";

import {
  CalendarDays,
  CircleCheck,
  FileDown,
  CircleSlash,
  IndianRupee,
  LayoutDashboard,
  Mail,
  RefreshCw,
  Search,
  UtensilsCrossed,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/lib/app-context";
import { fetchBookings, fetchRoster } from "@/lib/data";
import { exportBookingsXlsx } from "@/lib/export";
import { addDaysKey, formatDateKey, formatISTTime } from "@/lib/ist";
import { errMsg } from "@/lib/supabase";
import { PLATE_COST_INR, type Booking, type Employee } from "@/lib/types";
import { EmailPreviewModal } from "../EmailPreviewModal";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, KpiCard, SkeletonRows, cn, inputClass, td, th } from "../ui";

type Filter = "all" | "served" | "unavailed";
const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });

export function DashboardView() {
  const { persona, dateKey: todayKey, toast } = useApp();
  const [dateKey, setDateKey] = useState(todayKey);
  useEffect(() => {
    if (todayKey && !dateKey) setDateKey(todayKey);
  }, [todayKey, dateKey]);
  const isFuture = !!todayKey && dateKey > todayKey;
  const [exporting, setExporting] = useState(false);
  const role = persona.role;
  const isAdmin = role === "Admin";
  // Supervisor: strictly their own team. Admin & Cafeteria: everyone.
  const scopeEmail = role === "Supervisor" ? persona.email : undefined;

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [roster, setRoster] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [emailOpen, setEmailOpen] = useState(false);

  const load = useCallback(
    async (silent = false) => {
      if (!dateKey) return;
      silent ? setRefreshing(true) : setLoading(true);
      setError(null);
      try {
        const [b, r] = await Promise.all([
          fetchBookings(dateKey, { supervisorEmail: scopeEmail }),
          fetchRoster({ supervisorEmail: scopeEmail }),
        ]);
        setBookings(b);
        setRoster(r);
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dateKey, scopeEmail]
  );

  useEffect(() => {
    load();
    const t = setInterval(() => load(true), 30_000); // live-ish refresh
    return () => clearInterval(t);
  }, [load]);

  const shiftById = useMemo(() => new Map(roster.map((e) => [e.emp_id, e.shift_type])), [roster]);
  const booked = useMemo(() => bookings.filter((b) => b.booked), [bookings]);
  const served = booked.filter((b) => b.served).length;
  // For future dates nobody has "missed" a meal yet.
  const unavailed = isFuture ? 0 : booked.length - served;

  const doExport = async () => {
    setExporting(true);
    try {
      await exportBookingsXlsx(dateKey, bookings, roster, todayKey);
      toast("success", "Excel downloaded", `NimbleBites_Bookings_${dateKey}.xlsx`);
    } catch (e) {
      toast("danger", "Export failed", errMsg(e));
    } finally {
      setExporting(false);
    }
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return booked.filter((b) => {
      if (filter === "served" && !b.served) return false;
      if (filter === "unavailed" && (b.served || isFuture)) return false;
      if (!q) return true;
      return [b.emp_id, b.employee_name, b.department].some((v) => v.toLowerCase().includes(q));
    });
  }, [booked, filter, query, isFuture]);

  const scopeLabel =
    role === "Supervisor" ? `Your team only · ${persona.email}` : role === "Cafeteria" ? "All employees · Cafeteria view" : "All employees · Admin view";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-500">
          <Badge tone={role === "Supervisor" ? "info" : "primary"}>{scopeLabel}</Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-lg border border-line bg-white px-2 py-1">
            <CalendarDays className="h-4 w-4 text-primary" />
            <input
              type="date"
              value={dateKey}
              max={todayKey ? addDaysKey(todayKey, 7) : undefined}
              onChange={(e) => e.target.value && setDateKey(e.target.value)}
              className="border-0 bg-transparent text-sm text-zinc-800 focus:outline-none"
              aria-label="Dashboard date"
            />
            {dateKey !== todayKey && (
              <button onClick={() => setDateKey(todayKey)} className="text-xs font-medium text-primary hover:underline">
                Today
              </button>
            )}
          </div>
          <Button variant="secondary" icon={RefreshCw} onClick={() => load(true)} loading={refreshing}>
            Refresh
          </Button>
          {isAdmin && (
            <Button variant="secondary" icon={FileDown} onClick={doExport} loading={exporting} disabled={loading}>
              Export Excel
            </Button>
          )}
          {isAdmin && (
            <Button variant="primary" icon={Mail} onClick={() => setEmailOpen(true)} disabled={loading}>
              Preview Automated Emails
            </Button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => load()} />}

      <div className={cn("grid gap-4 sm:grid-cols-2", isAdmin ? "xl:grid-cols-4" : "xl:grid-cols-3")}>
        <KpiCard label={dateKey === todayKey ? "Booked Today" : "Booked"} value={booked.length} icon={UtensilsCrossed} tone="primary" loading={loading} hint="Total plates" />
        <KpiCard
          label={dateKey === todayKey ? "Served Today" : "Served"}
          value={served}
          icon={CircleCheck}
          tone="success"
          loading={loading}
          hint={booked.length ? `${Math.round((served / booked.length) * 100)}% availed` : "—"}
        />
        <KpiCard label="Did Not Avail Food" value={unavailed} icon={CircleSlash} tone="warning" loading={loading} hint={isFuture ? "Upcoming date" : "Booked but not served"} />
        {/* Food waste is an Admin-only metric — never rendered for Supervisor or Cafeteria. */}
        {isAdmin && (
          <KpiCard
            label="Food Waste"
            value={inr.format(unavailed * PLATE_COST_INR)}
            icon={IndianRupee}
            tone="danger"
            loading={loading}
            hint={`${unavailed} plates × ₹${PLATE_COST_INR}`}
          />
        )}
      </div>

      <Card>
        <CardHeader
          title={dateKey === todayKey ? "Today's Bookings" : `Bookings · ${formatDateKey(dateKey)}`}
          subtitle={`${rows.length} of ${booked.length} shown · auto-refreshes every 30s`}
          icon={LayoutDashboard}
          actions={
            <>
              <div className="flex rounded-lg border border-line bg-canvas p-0.5">
                {(
                  [
                    ["all", "All"],
                    ["served", "Served"],
                    ["unavailed", "Did Not Avail"],
                  ] as [Filter, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setFilter(id)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium",
                      filter === id ? "bg-white text-primary shadow-sm ring-1 ring-line" : "text-slate-500 hover:text-zinc-800"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search…" className={cn(inputClass, "w-48 pl-8")} />
              </div>
            </>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-line bg-canvas">
              <tr>
                <th className={th}>Emp ID</th>
                <th className={th}>Name</th>
                <th className={th}>Department</th>
                <th className={th}>Shift</th>
                <th className={th}>Status</th>
                <th className={th}>Last update</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={6} cols={6} />
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6}>
                    <EmptyState
                      icon={UtensilsCrossed}
                      title={booked.length ? "No rows match this filter" : "No meals booked today"}
                      description={booked.length ? undefined : "Bookings made before 11:00 PM IST will appear here."}
                    />
                  </td>
                </tr>
              ) : (
                rows.map((b) => {
                  const shift = shiftById.get(b.emp_id);
                  return (
                    <tr key={b.emp_id} className="border-b border-line last:border-0 hover:bg-slate-50/60">
                      <td className={cn(td, "font-mono text-xs font-semibold text-zinc-900")}>{b.emp_id}</td>
                      <td className={cn(td, "font-medium text-zinc-900")}>{b.employee_name}</td>
                      <td className={td}>{b.department}</td>
                      <td className={td}>{shift ? <Badge tone={shift === "Night" ? "primary" : "info"}>{shift}</Badge> : "—"}</td>
                      <td className={td}>
                        {b.served ? (
                          <Badge tone="success" dot>Served</Badge>
                        ) : isFuture ? (
                          <Badge tone="primary" dot>Booked</Badge>
                        ) : (
                          <Badge tone="warning" dot>Did Not Avail Food</Badge>
                        )}
                      </td>
                      <td className={cn(td, "text-xs text-slate-500")}>{formatISTTime(b.updated_at)}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {isAdmin && emailOpen && (
        <EmailPreviewModal
          open={emailOpen}
          onClose={() => setEmailOpen(false)}
          dateKey={dateKey}
          bookings={bookings}
          roster={roster}
          onCopied={() => toast("success", "Email copied to clipboard")}
        />
      )}
    </div>
  );
}
