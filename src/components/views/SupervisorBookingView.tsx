"use client";

import { CalendarCheck, CalendarDays, CalendarPlus, CalendarX, CalendarOff, Lock, RefreshCw, Search, Unlock, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/lib/app-context";
import { deleteLeave, fetchBookings, fetchLeaves, fetchRoster, isMissingTable, setBooking } from "@/lib/data";
import { CUTOFF_LABEL, addDaysKey, formatDateKey, timeToCutoff } from "@/lib/ist";
import { errMsg } from "@/lib/supabase";
import type { Booking, Employee } from "@/lib/types";
import { LeaveImportModal } from "../LeaveImportModal";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, KpiCard, SkeletonRows, cn, inputClass, td, th } from "../ui";

/** How many days ahead a booking can be made. */
const MAX_DAYS_AHEAD = 7;

export function SupervisorBookingView() {
  const { persona, dateKey: todayKey, ist, isAfterCutoff, canEditDate, toast } = useApp();
  const isAdmin = persona.role === "Admin";
  const scopeEmail = isAdmin ? undefined : persona.email;

  const [bookingDate, setBookingDate] = useState(todayKey);
  const [team, setTeam] = useState<Employee[]>([]);
  const [bookings, setBookings] = useState<Record<string, Booking>>({});
  const [leaveIds, setLeaveIds] = useState<Set<string>>(new Set());
  const [leavesReady, setLeavesReady] = useState(true); // false until leaves.sql has been run
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<"book" | "cancel" | null>(null);
  const [query, setQuery] = useState("");
  const [leaveOpen, setLeaveOpen] = useState(false);
  const headerBox = useRef<HTMLInputElement>(null);

  // Follow "today" once the clock is ready (and across midnight).
  useEffect(() => {
    if (todayKey && (!bookingDate || bookingDate < todayKey)) setBookingDate(todayKey);
  }, [todayKey, bookingDate]);

  const isToday = bookingDate === todayKey;
  const tomorrowKey = todayKey ? addDaysKey(todayKey, 1) : "";
  const maxKey = todayKey ? addDaysKey(todayKey, MAX_DAYS_AHEAD) : "";
  const canEdit = canEditDate(bookingDate);
  const dayLocked = isToday && isAfterCutoff; // cutoff only applies to the current day

  const load = useCallback(async () => {
    if (!bookingDate) return;
    setLoading(true);
    setError(null);
    setSelected(new Set());
    try {
      const [roster, booked] = await Promise.all([
        fetchRoster({ supervisorEmail: scopeEmail, activeOnly: true }),
        fetchBookings(bookingDate, { supervisorEmail: scopeEmail }),
      ]);
      setTeam(roster);
      setBookings(Object.fromEntries(booked.map((b) => [b.emp_id, b])));
      try {
        const leaves = await fetchLeaves(bookingDate, bookingDate, { supervisorEmail: scopeEmail });
        setLeaveIds(new Set(leaves.map((l) => l.emp_id)));
        setLeavesReady(true);
      } catch (e) {
        if (!isMissingTable(e)) throw e;
        setLeaveIds(new Set());
        setLeavesReady(false);
      }
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [bookingDate, scopeEmail]);

  useEffect(() => {
    load();
  }, [load]);

  const onLeave = (id: string) => leaveIds.has(id);
  const leaveCount = team.filter((e) => onLeave(e.emp_id)).length;
  const bookedCount = team.filter((e) => bookings[e.emp_id]?.booked).length;
  const notBooked = team.filter((e) => !bookings[e.emp_id]?.booked && !onLeave(e.emp_id)).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return team;
    return team.filter((e) => [e.emp_id, e.full_name, e.department, e.supervisor_email].some((v) => v.toLowerCase().includes(q)));
  }, [team, query]);

  // Rows that can be ticked: not served and not on leave.
  const selectable = useMemo(
    () => filtered.filter((e) => !bookings[e.emp_id]?.served && !leaveIds.has(e.emp_id)),
    [filtered, bookings, leaveIds]
  );
  const selectedVisible = selectable.filter((e) => selected.has(e.emp_id));
  const allChecked = selectable.length > 0 && selectedVisible.length === selectable.length;
  const someChecked = selectedVisible.length > 0 && !allChecked;
  const toBook = selectedVisible.filter((e) => !bookings[e.emp_id]?.booked);
  const toCancel = selectedVisible.filter((e) => bookings[e.emp_id]?.booked);

  useEffect(() => {
    if (headerBox.current) headerBox.current.indeterminate = someChecked;
  }, [someChecked]);

  const toggleAll = () => setSelected(allChecked ? new Set() : new Set(selectable.map((e) => e.emp_id)));
  const toggleOne = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const markPending = (ids: string[], on: boolean) =>
    setPending((s) => {
      const n = new Set(s);
      ids.forEach((id) => (on ? n.add(id) : n.delete(id)));
      return n;
    });

  const lockedToast = () => toast("danger", "Booking locked", `Cutoff ${CUTOFF_LABEL} has passed.`);

  const toggle = async (emp: Employee) => {
    if (!canEdit) return lockedToast();
    const current = bookings[emp.emp_id];
    const nextBooked = !current?.booked;
    if (!nextBooked && current?.served) return toast("warning", "Already served");
    if (nextBooked && onLeave(emp.emp_id)) return toast("warning", "On leave", emp.full_name);
    markPending([emp.emp_id], true);
    try {
      const saved = await setBooking(emp, bookingDate, nextBooked);
      setBookings((b) => ({ ...b, [emp.emp_id]: saved }));
      toast(nextBooked ? "success" : "info", nextBooked ? "Booked" : "Cancelled", emp.full_name);
    } catch (e) {
      toast("danger", "Could not update booking", errMsg(e));
    } finally {
      markPending([emp.emp_id], false);
    }
  };

  const applyBulk = async (mode: "book" | "cancel") => {
    if (!canEdit) return lockedToast();
    const targets = mode === "book" ? toBook : toCancel;
    if (!targets.length) return;
    setBulk(mode);
    markPending(
      targets.map((e) => e.emp_id),
      true
    );
    let ok = 0;
    let fail = 0;
    for (let i = 0; i < targets.length; i += 10) {
      await Promise.all(
        targets.slice(i, i + 10).map(async (emp) => {
          try {
            const saved = await setBooking(emp, bookingDate, mode === "book");
            setBookings((b) => ({ ...b, [emp.emp_id]: saved }));
            ok++;
          } catch {
            fail++;
          } finally {
            markPending([emp.emp_id], false);
          }
        })
      );
    }
    setBulk(null);
    setSelected(new Set());
    const verb = mode === "book" ? "Booked" : "Cancelled";
    if (fail) toast("warning", `${verb} ${ok}, ${fail} failed`);
    else toast("success", `${verb} ${ok}`);
  };

  const removeLeave = async (emp: Employee) => {
    markPending([emp.emp_id], true);
    try {
      await deleteLeave(emp.emp_id, bookingDate);
      setLeaveIds((s) => {
        const n = new Set(s);
        n.delete(emp.emp_id);
        return n;
      });
      toast("info", "Leave removed", emp.full_name);
    } catch (e) {
      toast("danger", "Could not remove leave", errMsg(e));
    } finally {
      markPending([emp.emp_id], false);
    }
  };

  const countdown = ist ? timeToCutoff(ist) : null;

  return (
    <div className="space-y-6">
      {/* Date + cutoff status */}
      <Card className="flex flex-wrap items-center gap-3 px-5 py-3">
        <CalendarDays className="h-5 w-5 text-primary" />
        <div className="flex rounded-lg border border-line bg-canvas p-0.5">
          {[
            [todayKey, "Today"],
            [tomorrowKey, "Tomorrow"],
          ].map(([key, label]) => (
            <button
              key={label}
              onClick={() => setBookingDate(key)}
              className={cn(
                "rounded-md px-3 py-1 text-xs font-medium",
                bookingDate === key ? "bg-white text-primary shadow-sm ring-1 ring-line" : "text-slate-500 hover:text-zinc-800"
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <input
          type="date"
          value={bookingDate}
          min={todayKey}
          max={maxKey}
          onChange={(e) => e.target.value && setBookingDate(e.target.value)}
          className={inputClass.replace("w-full", "w-auto")}
          aria-label="Booking date"
        />
        <span className="text-sm font-semibold text-zinc-900">{formatDateKey(bookingDate)}</span>
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold",
            dayLocked ? "bg-danger-soft text-rose-700" : "bg-success-soft text-emerald-700"
          )}
        >
          {dayLocked ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
          {dayLocked
            ? isAdmin
              ? "Locked · Admin override"
              : "Locked"
            : isToday
              ? `Open till ${CUTOFF_LABEL}${countdown ? ` · ${countdown} left` : ""}`
              : "Open"}
        </span>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label={isAdmin ? "Active Employees" : "Team Active"} value={team.length} icon={Users} tone="info" loading={loading} />
        <KpiCard label="Booked" value={bookedCount} icon={CalendarCheck} tone="primary" loading={loading} />
        <KpiCard
          label="Not Booked"
          value={notBooked}
          icon={CalendarX}
          tone="warning"
          loading={loading}
          hint={leaveCount ? `${leaveCount} on leave` : undefined}
        />
      </div>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <Card>
        <CardHeader
          title={isAdmin ? "All Active Employees" : "My Team"}
          icon={CalendarCheck}
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" className={cn(inputClass, "w-48 pl-8")} />
              </div>
              <Button
                variant="secondary"
                icon={CalendarOff}
                onClick={() => setLeaveOpen(true)}
                disabled={loading || !leavesReady}
                title={leavesReady ? undefined : "Run supabase/leaves.sql in Supabase first"}
              >
                Import leave
              </Button>
              <Button variant="ghost" icon={RefreshCw} onClick={load} disabled={loading} aria-label="Refresh" title="Refresh" />
            </>
          }
        />

        <div className="flex flex-wrap items-center gap-3 border-b border-line bg-canvas/60 px-5 py-2.5">
          <label className={cn("flex items-center gap-2 text-sm font-medium", canEdit ? "text-zinc-800" : "text-slate-400")}>
            <input
              type="checkbox"
              checked={allChecked}
              onChange={toggleAll}
              disabled={!canEdit || loading || selectable.length === 0}
              className="h-4 w-4 accent-[#0069B4]"
            />
            Select all
          </label>
          {selectedVisible.length > 0 && <span className="text-xs text-slate-500">{selectedVisible.length} selected</span>}
          <div className="ml-auto flex gap-2">
            <Button size="sm" icon={CalendarPlus} onClick={() => applyBulk("book")} loading={bulk === "book"} disabled={!canEdit || !toBook.length || bulk !== null}>
              Book ({toBook.length})
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={CalendarX}
              onClick={() => applyBulk("cancel")}
              loading={bulk === "cancel"}
              disabled={!canEdit || !toCancel.length || bulk !== null}
              className="text-rose-600 hover:bg-rose-50"
            >
              Cancel ({toCancel.length})
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-line bg-canvas">
              <tr>
                <th className={cn(th, "w-10 pr-0")}>
                  <input
                    ref={headerBox}
                    type="checkbox"
                    checked={allChecked}
                    onChange={toggleAll}
                    disabled={!canEdit || loading || selectable.length === 0}
                    className="h-4 w-4 accent-[#0069B4]"
                    aria-label="Select all employees"
                  />
                </th>
                <th className={th}>Emp ID</th>
                <th className={th}>Name</th>
                <th className={th}>Department</th>
                <th className={th}>Shift</th>
                {isAdmin && <th className={th}>Supervisor</th>}
                <th className={th}>Status</th>
                <th className={cn(th, "text-right")}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={6} cols={isAdmin ? 8 : 7} />
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8}>
                    <EmptyState icon={Users} title={query ? "No matches" : "No active employees"} />
                  </td>
                </tr>
              ) : (
                filtered.map((emp) => {
                  const b = bookings[emp.emp_id];
                  const isBooked = !!b?.booked;
                  const leave = onLeave(emp.emp_id);
                  const busy = pending.has(emp.emp_id);
                  const checked = selected.has(emp.emp_id);
                  return (
                    <tr
                      key={emp.emp_id}
                      className={cn("border-b border-line last:border-0 hover:bg-slate-50/60", checked && "bg-primary-soft/50", leave && "bg-amber-50/40")}
                    >
                      <td className={cn(td, "w-10 pr-0")}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOne(emp.emp_id)}
                          disabled={!canEdit || !!b?.served || leave}
                          className="h-4 w-4 accent-[#0069B4]"
                          aria-label={`Select ${emp.full_name}`}
                        />
                      </td>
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
                        ) : leave ? (
                          <span className="inline-flex items-center gap-1">
                            <Badge tone="warning" dot>On leave</Badge>
                            <button
                              onClick={() => removeLeave(emp)}
                              disabled={busy}
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"
                              aria-label={`Remove leave for ${emp.full_name}`}
                              title="Remove leave"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        ) : isBooked ? (
                          <Badge tone="primary" dot>Booked</Badge>
                        ) : (
                          <Badge tone="neutral">Not booked</Badge>
                        )}
                      </td>
                      <td className={cn(td, "text-right")}>
                        {b?.served || leave ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : (
                          <Button
                            size="sm"
                            variant={isBooked ? "secondary" : "primary"}
                            icon={!canEdit ? Lock : isBooked ? CalendarX : CalendarPlus}
                            loading={busy}
                            disabled={!canEdit || bulk !== null}
                            onClick={() => toggle(emp)}
                            className={cn("w-[96px]", isBooked && "text-rose-600 hover:bg-rose-50")}
                          >
                            {isBooked ? "Cancel" : "Book"}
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

      {leaveOpen && (
        <LeaveImportModal
          open={leaveOpen}
          onClose={() => setLeaveOpen(false)}
          team={team}
          todayKey={todayKey}
          onImported={load}
        />
      )}
    </div>
  );
}

