"use client";

import { CircleAlert, CircleCheck, CircleX, Clock, ListChecks, RefreshCw, ScanLine, Search, UtensilsCrossed } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/lib/app-context";
import { fetchBookings, serveMeal, type ServeResult } from "@/lib/data";
import { formatISTTime } from "@/lib/ist";
import { errMsg } from "@/lib/supabase";
import type { Booking } from "@/lib/types";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, SkeletonRows, cn, inputClass, td, th } from "../ui";

interface ScanLog {
  at: Date;
  input: string;
  result: ServeResult;
}

const RESULT_STYLE = {
  success: { tone: "success" as const, icon: CircleCheck, box: "border-emerald-200 bg-success-soft text-emerald-800" },
  termed: { tone: "danger" as const, icon: CircleX, box: "border-rose-200 bg-danger-soft text-rose-800" },
  not_booked: { tone: "warning" as const, icon: CircleAlert, box: "border-amber-200 bg-warning-soft text-amber-800" },
  already_served: { tone: "warning" as const, icon: CircleAlert, box: "border-amber-200 bg-warning-soft text-amber-800" },
};

export function CafeteriaCounterView() {
  const { dateKey, toast } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);

  const [empId, setEmpId] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [last, setLast] = useState<ScanLog | null>(null);
  const [log, setLog] = useState<ScanLog[]>([]);

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowBusy, setRowBusy] = useState<Set<string>>(new Set());
  const [queueQuery, setQueueQuery] = useState("");

  const loadQueue = useCallback(
    async (silent = false) => {
      if (!dateKey) return;
      silent ? setRefreshing(true) : setLoading(true);
      setError(null);
      try {
        setBookings(await fetchBookings(dateKey));
      } catch (e) {
        setError(errMsg(e));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [dateKey]
  );

  useEffect(() => {
    loadQueue();
    const t = setInterval(() => loadQueue(true), 20_000);
    return () => clearInterval(t);
  }, [loadQueue]);

  useEffect(() => inputRef.current?.focus(), []);

  const queue = useMemo(() => {
    const q = queueQuery.trim().toLowerCase();
    return bookings
      .filter((b) => b.booked && !b.served)
      .filter((b) => !q || [b.emp_id, b.employee_name, b.department].some((v) => v.toLowerCase().includes(q)));
  }, [bookings, queueQuery]);

  const bookedTotal = bookings.filter((b) => b.booked).length;
  const servedTotal = bookings.filter((b) => b.booked && b.served).length;

  /** Shared by the scan box and the queue's row buttons. */
  const process = async (raw: string): Promise<ServeResult | null> => {
    const id = raw.trim();
    if (!id) return null;
    try {
      const result = await serveMeal(id, dateKey);
      const entry: ScanLog = { at: new Date(), input: id, result };
      setLast(entry);
      setLog((l) => [entry, ...l].slice(0, 8));

      const who = result.employee ? `${result.employee.full_name} (${result.employee.emp_id})` : id;
      if (result.outcome === "success") {
        toast("success", result.message, who);
        const updated = result.booking;
        if (updated) setBookings((bs) => bs.map((b) => (b.emp_id === updated.emp_id ? updated : b)));
      } else {
        toast(result.outcome === "termed" ? "danger" : "warning", result.message, who);
        if (result.outcome === "already_served") loadQueue(true); // another counter served it
      }
      return result;
    } catch (e) {
      toast("danger", "Verification failed", errMsg(e));
      return null;
    }
  };

  const onVerify = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!empId.trim() || verifying) return;
    setVerifying(true);
    const r = await process(empId);
    setVerifying(false);
    if (r) setEmpId("");
    inputRef.current?.focus();
  };

  const onRowServe = async (id: string) => {
    setRowBusy((s) => new Set(s).add(id));
    await process(id);
    setRowBusy((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  };

  const lastStyle = last ? RESULT_STYLE[last.result.outcome] : null;
  const LastIcon = lastStyle?.icon;

  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        {/* Scanner */}
        <Card>
          <CardHeader title="Verify & Serve" subtitle={`Scan or type an Employee ID · ${dateKey} (IST)`} icon={ScanLine} />
          <form onSubmit={onVerify} className="space-y-4 p-5">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <ScanLine className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
                <input
                  ref={inputRef}
                  value={empId}
                  onChange={(e) => setEmpId(e.target.value)}
                  placeholder="e.g. NB1001"
                  autoComplete="off"
                  spellCheck={false}
                  disabled={verifying}
                  className={cn(inputClass, "h-12 pl-11 font-mono text-lg uppercase tracking-wider placeholder:normal-case placeholder:tracking-normal")}
                  aria-label="Employee ID"
                />
              </div>
              <Button type="submit" size="lg" variant="success" icon={CircleCheck} loading={verifying} disabled={!empId.trim()} className="h-12">
                Verify &amp; Mark Served
              </Button>
            </div>

            {last && lastStyle && LastIcon ? (
              <div className={cn("flex items-start gap-3 rounded-xl border px-4 py-3", lastStyle.box)}>
                <LastIcon className="mt-0.5 h-5 w-5 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">{last.result.message}</p>
                  <p className="text-xs opacity-80">
                    {last.result.employee
                      ? `${last.result.employee.full_name} · ${last.result.employee.emp_id} · ${last.result.employee.department}`
                      : `No employee found for "${last.input}"`}
                  </p>
                </div>
                <span className="font-mono text-[11px] opacity-70">{formatISTTime(last.at.toISOString())}</span>
              </div>
            ) : (
              <p className="text-xs text-slate-500">
                Press <kbd className="rounded border border-line bg-canvas px-1 font-mono">Enter</kbd> after scanning. Termed, unbooked and
                already-served IDs are blocked automatically.
              </p>
            )}
          </form>
        </Card>

        {/* Stats + recent scans */}
        <Card>
          <CardHeader title="Counter Activity" subtitle="This session" icon={Clock} />
          <div className="grid grid-cols-3 divide-x divide-line border-b border-line">
            {[
              ["Booked", bookedTotal, "text-primary"],
              ["Served", servedTotal, "text-success"],
              ["Pending", bookedTotal - servedTotal, "text-warning"],
            ].map(([label, value, color]) => (
              <div key={label as string} className="px-4 py-3 text-center">
                <p className={cn("font-mono text-2xl font-semibold tabular-nums", color as string)}>{loading ? "–" : (value as number)}</p>
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label as string}</p>
              </div>
            ))}
          </div>
          <ul className="divide-y divide-line">
            {log.length === 0 ? (
              <li className="px-5 py-6 text-center text-xs text-slate-400">No scans yet</li>
            ) : (
              log.map((l, i) => {
                const s = RESULT_STYLE[l.result.outcome];
                return (
                  <li key={i} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                    <span className="font-mono text-xs font-semibold text-zinc-900">{l.result.employee?.emp_id ?? l.input}</span>
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-500">{l.result.employee?.full_name ?? "Unknown"}</span>
                    <Badge tone={s.tone}>{l.result.outcome === "success" ? "Served" : "Blocked"}</Badge>
                  </li>
                );
              })
            )}
          </ul>
        </Card>
      </div>

      {error && <ErrorBanner message={error} onRetry={() => loadQueue()} />}

      {/* Pending queue */}
      <Card>
        <CardHeader
          title="Pending / Unserved Queue"
          subtitle={`${queue.length} booked meals waiting to be served · auto-refreshes every 20s`}
          icon={ListChecks}
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={queueQuery}
                  onChange={(e) => setQueueQuery(e.target.value)}
                  placeholder="Filter queue…"
                  className={cn(inputClass, "w-48 pl-8")}
                />
              </div>
              <Button variant="secondary" icon={RefreshCw} onClick={() => loadQueue(true)} loading={refreshing}>
                Refresh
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
                <th className={th}>Supervisor</th>
                <th className={cn(th, "text-right")}>Action</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={5} cols={5} />
              ) : queue.length === 0 ? (
                <tr>
                  <td colSpan={5}>
                    <EmptyState
                      icon={UtensilsCrossed}
                      title={bookedTotal ? "Queue is clear" : "No meals booked today"}
                      description={bookedTotal ? "Every booked meal has been served." : undefined}
                    />
                  </td>
                </tr>
              ) : (
                queue.map((b) => (
                  <tr key={b.emp_id} className="border-b border-line last:border-0 hover:bg-slate-50/60">
                    <td className={cn(td, "font-mono text-xs font-semibold text-zinc-900")}>{b.emp_id}</td>
                    <td className={cn(td, "font-medium text-zinc-900")}>{b.employee_name}</td>
                    <td className={td}>{b.department}</td>
                    <td className={cn(td, "text-xs text-slate-500")}>{b.supervisor_email}</td>
                    <td className={cn(td, "text-right")}>
                      <Button size="sm" variant="success" icon={CircleCheck} loading={rowBusy.has(b.emp_id)} onClick={() => onRowServe(b.emp_id)}>
                        Mark Served
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
