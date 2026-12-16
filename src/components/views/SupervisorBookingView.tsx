"use client";

import { CalendarCheck, CalendarPlus, CalendarX, Clock, Lock, RefreshCw, Search, ShieldCheck, Unlock, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/lib/app-context";
import { fetchBookings, fetchRoster, setBooking } from "@/lib/data";
import { timeToCutoff } from "@/lib/ist";
import { errMsg } from "@/lib/supabase";
import type { Booking, Employee } from "@/lib/types";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, KpiCard, SkeletonRows, cn, inputClass, td, th } from "../ui";

export function SupervisorBookingView() {
  const { persona, dateKey, ist, isAfterCutoff, canEditBookings, cutoffMode, toast } = useApp();
  const isAdmin = persona.role === "Admin";
  const scopeEmail = isAdmin ? undefined : persona.email;

  const [team, setTeam] = useState<Employee[]>([]);
  const [bookings, setBookings] = useState<Record<string, Booking>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [bulkLoading, setBulkLoading] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    if (!dateKey) return;
    setLoading(true);
    setError(null);
    try {
      const [roster, booked] = await Promise.all([
        fetchRoster({ supervisorEmail: scopeEmail, activeOnly: true }),
        fetchBookings(dateKey, { supervisorEmail: scopeEmail }),
      ]);
      setTeam(roster);
      setBookings(Object.fromEntries(booked.map((b) => [b.emp_id, b])));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [dateKey, scopeEmail]);

  useEffect(() => {
    load();
  }, [load]);

  const bookedCount = team.filter((e) => bookings[e.emp_id]?.booked).length;
  const servedCount = team.filter((e) => bookings[e.emp_id]?.served).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return team;
    return team.filter((e) =>
      [e.emp_id, e.full_name, e.department, e.supervisor_email].some((v) => v.toLowerCase().includes(q))
    );
  }, [team, query]);

  const markPending = (id: string, on: boolean) =>
    setPending((s) => {
      const n = new Set(s);
      if (on) n.add(id);
      else n.delete(id);
      return n;
    });

  const toggle = async (emp: Employee) => {
    if (!canEditBookings) {
      toast("danger", "Booking locked", "The 3:00 PM IST cutoff has passed. Only Admin can override.");
      return;
    }
    const current = bookings[emp.emp_id];
    const nextBooked = !current?.booked;
    if (!nextBooked && current?.served) {
      toast("warning", "Cannot cancel", `${emp.full_name}'s meal has already been served.`);
      return;
    }
    markPending(emp.emp_id, true);
    try {
      const saved = await setBooking(emp, dateKey, nextBooked);
      setBookings((b) => ({ ...b, [emp.emp_id]: saved }));
      toast(nextBooked ? "success" : "info", nextBooked ? "Meal booked" : "Meal cancelled", `${emp.full_name} (${emp.emp_id})`);
    } catch (e) {
      toast("danger", "Could not update booking", errMsg(e));
    } finally {
      markPending(emp.emp_id, false);
    }
  };

  const bookAll = async () => {
    if (!canEditBookings) return;
    const targets = filtered.filter((e) => !bookings[e.emp_id]?.booked);
    if (!targets.length) return;
    setBulkLoading(true);
    targets.forEach((e) => markPending(e.emp_id, true));
    let ok = 0;
    let fail = 0;
    await Promise.all(
      targets.map(async (emp) => {
        try {
          const saved = await setBooking(emp, dateKey, true);
          setBookings((b) => ({ ...b, [emp.emp_id]: saved }));
          ok++;
        } catch {
          fail++;
        } finally {
          markPending(emp.emp_id, false);
        }
      })
    );
    setBulkLoading(false);
    if (fail) toast("warning", `Booked ${ok}, ${fail} failed`, "Retry the remaining rows.");
    else toast("success", `Booked ${ok} meals`);
  };

  const countdown = ist ? timeToCutoff(ist) : null;
  const pendingToBook = filtered.filter((e) => !bookings[e.emp_id]?.booked).length;

  return (
    <div className="space-y-6">
      {/* Cutoff banner */}
      <div
        className={cn(
          "flex flex-wrap items-center gap-4 rounded-xl border px-5 py-4",
          isAfterCutoff ? "border-rose-200 bg-danger-soft" : "border-emerald-200 bg-success-soft"
        )}
      >
        <div
          className={cn(
            "flex h-10 w-10 items-center justify-center rounded-full text-white",
            isAfterCutoff ? "bg-danger" : "bg-success"
          )}
        >
          {isAfterCutoff ? <Lock className="h-5 w-5" /> : <Unlock className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-semibold", isAfterCutoff ? "text-rose-800" : "text-emerald-800")}>
            {isAfterCutoff ? "Booking Locked — 3:00 PM IST cutoff has passed" : "Booking Open — closes at 3:00 PM IST"}
          </p>
          <p className={cn("text-xs", isAfterCutoff ? "text-rose-700" : "text-emerald-700")}>
            <Clock className="mr-1 inline h-3 w-3" />
            {ist ? `${ist.dateLabel} · ${ist.timeLabel} IST` : "—"}
            {!isAfterCutoff && countdown && cutoffMode === "auto" && ` · ${countdown} left`}
            {cutoffMode !== "auto" && " · Simulated by Demo Cutoff Simulator"}
          </p>
        </div>
        {isAdmin && isAfterCutoff && (
          <Badge tone="primary">
            <ShieldCheck className="h-3 w-3" /> Admin override active
          </Badge>
        )}
      </div>

      {/* Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard
          label={isAdmin ? "Active Employees" : "Team Active"}
          value={team.length}
          icon={Users}
          tone="info"
          loading={loading}
          hint={isAdmin ? "All supervisors" : persona.email}
        />
        <KpiCard
          label="Booked Today"
          value={bookedCount}
          icon={CalendarCheck}
          tone="primary"
          loading={loading}
          hint={team.length ? `${Math.round((bookedCount / team.length) * 100)}% of active` : "—"}
        />
        <KpiCard label="Not Booked" value={team.length - bookedCount} icon={CalendarX} tone="warning" loading={loading} hint={`${servedCount} already served`} />
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <Card>
        <CardHeader
          title={isAdmin ? "All Active Employees" : "My Active Team"}
          subtitle={`Booking date ${dateKey || "—"} (IST)`}
          icon={CalendarCheck}
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search employee…"
                  className={cn(inputClass, "w-56 pl-8")}
                />
              </div>
              <Button variant="secondary" size="md" icon={RefreshCw} onClick={load} disabled={loading}>
                Refresh
              </Button>
              <Button
                variant="primary"
                icon={CalendarPlus}
                onClick={bookAll}
                loading={bulkLoading}
                disabled={!canEditBookings || loading || pendingToBook === 0}
              >
                Book all ({pendingToBook})
              </Button>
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
                {isAdmin && <th className={th}>Supervisor</th>}
                <th className={th}>Today</th>
                <th className={cn(th, "text-right")}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={6} cols={isAdmin ? 7 : 6} />
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Users}
                      title={query ? "No matching employees" : "No active employees"}
                      description={
                        query ? "Try a different search." : isAdmin ? "Add employees from Admin Roster." : "No active employees are assigned to you."
                      }
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((emp) => {
                  const b = bookings[emp.emp_id];
                  const isBooked = !!b?.booked;
                  const busy = pending.has(emp.emp_id);
                  return (
                    <tr key={emp.emp_id} className="border-b border-line last:border-0 hover:bg-slate-50/60">
                      <td className={cn(td, "font-mono text-xs font-semibold text-zinc-900")}>{emp.emp_id}</td>
                      <td className={cn(td, "font-medium text-zinc-900")}>{emp.full_name}</td>
                      <td className={td}>{emp.department}</td>
                      <td className={td}>
                        <Badge tone={emp.shift_type === "Night" ? "primary" : "info"}>{emp.shift_type}</Badge>
                      </td>
                      {isAdmin && <td className={cn(td, "text-xs text-slate-500")}>{emp.supervisor_email}</td>}
                      <td className={td}>
                        {b?.served ? (
                          <Badge tone="success" dot>Served</Badge>
                        ) : isBooked ? (
                          <Badge tone="primary" dot>Booked</Badge>
                        ) : (
                          <Badge tone="neutral">Not booked</Badge>
                        )}
                      </td>
                      <td className={cn(td, "text-right")}>
                        {b?.served ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <Button
                            size="sm"
                            variant={isBooked ? "secondary" : "primary"}
                            icon={!canEditBookings ? Lock : isBooked ? CalendarX : CalendarPlus}
                            loading={busy}
                            disabled={!canEditBookings}
                            onClick={() => toggle(emp)}
                            className={cn("w-[118px]", isBooked && "text-rose-600 hover:bg-rose-50")}
                            title={!canEditBookings ? "Locked after 3:00 PM IST" : undefined}
                          >
                            {isBooked ? "Cancel Meal" : "Book Meal"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
