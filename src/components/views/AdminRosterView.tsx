"use client";

import { FileDown, FileSpreadsheet, Pencil, RefreshCw, RotateCcw, Save, Search, UserPlus, Users, UserX, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/lib/app-context";
import { fetchRoster, setEmploymentStatus, upsertEmployee } from "@/lib/data";
import { exportRosterXlsx } from "@/lib/export";
import { errMsg } from "@/lib/supabase";
import { SHIFTS, type Employee, type EmploymentStatus, type ShiftType } from "@/lib/types";
import { ExcelImportModal } from "../ExcelImportModal";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, Field, SkeletonRows, cn, inputClass, td, th } from "../ui";

const EMPTY_FORM = { emp_id: "", full_name: "", department: "", supervisor_email: "", shift_type: "Night" as ShiftType };
type FormState = typeof EMPTY_FORM;
type StatusFilter = "all" | EmploymentStatus;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdminRosterView() {
  const { persona, personas, dateKey, toast } = useApp();
  const isAdmin = persona.role === "Admin";

  const [roster, setRoster] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editing, setEditing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [importOpen, setImportOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const doExport = async () => {
    setExporting(true);
    try {
      await exportRosterXlsx(roster, dateKey);
      toast("success", "Roster downloaded", `${roster.length} employees`);
    } catch (e) {
      toast("danger", "Export failed", errMsg(e));
    } finally {
      setExporting(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRoster(await fetchRoster());
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const supervisorOptions = useMemo(() => {
    const s = new Set<string>(personas.filter((p) => p.role === "Supervisor").map((p) => p.email));
    roster.forEach((e) => s.add(e.supervisor_email));
    return Array.from(s).sort();
  }, [personas, roster]);

  const departments = useMemo(() => Array.from(new Set(roster.map((e) => e.department))).sort(), [roster]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return roster.filter((e) => {
      if (statusFilter !== "all" && e.employment_status !== statusFilter) return false;
      if (!q) return true;
      return [e.emp_id, e.full_name, e.department, e.supervisor_email, e.shift_type].some((v) => v.toLowerCase().includes(q));
    });
  }, [roster, query, statusFilter]);

  const counts = useMemo(
    () => ({
      all: roster.length,
      Active: roster.filter((e) => e.employment_status === "Active").length,
      Termed: roster.filter((e) => e.employment_status === "Termed").length,
    }),
    [roster]
  );

  // ------------------------------------------------------------ form
  const set = (k: keyof FormState, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setFormErrors((er) => ({ ...er, [k]: undefined }));
  };

  const startEdit = (e: Employee) => {
    setEditing(e.emp_id);
    setForm({
      emp_id: e.emp_id,
      full_name: e.full_name,
      department: e.department,
      supervisor_email: e.supervisor_email,
      shift_type: e.shift_type,
    });
    setFormErrors({});
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const resetForm = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
  };

  const validate = (): boolean => {
    const er: Partial<Record<keyof FormState, string>> = {};
    if (!form.emp_id.trim()) er.emp_id = "Required";
    else if (!/^[A-Za-z0-9_-]+$/.test(form.emp_id.trim())) er.emp_id = "Letters, numbers, - or _ only";
    if (!form.full_name.trim()) er.full_name = "Required";
    if (!form.department.trim()) er.department = "Required";
    if (!EMAIL_RE.test(form.supervisor_email.trim())) er.supervisor_email = "Valid email required";
    setFormErrors(er);
    return Object.keys(er).length === 0;
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !validate()) return;
    const id = form.emp_id.trim().toUpperCase();
    const existing = roster.find((r) => r.emp_id === id);
    const payload: Employee = {
      emp_id: id,
      full_name: form.full_name.trim(),
      department: form.department.trim(),
      supervisor_email: form.supervisor_email.trim().toLowerCase(),
      shift_type: form.shift_type,
      employment_status: existing?.employment_status ?? "Active",
    };
    setSaving(true);
    try {
      const saved = await upsertEmployee(payload, dateKey);
      setRoster((r) => {
        const i = r.findIndex((x) => x.emp_id === saved.emp_id);
        if (i === -1) return [...r, saved].sort((a, b) => a.emp_id.localeCompare(b.emp_id));
        const copy = [...r];
        copy[i] = saved;
        return copy;
      });
      const reassigned = existing && existing.supervisor_email !== saved.supervisor_email;
      toast(
        "success",
        existing ? (reassigned ? "Employee reassigned" : "Employee updated") : "Employee added",
        reassigned ? `${saved.full_name} → ${saved.supervisor_email}` : `${saved.full_name} (${saved.emp_id})`
      );
      setFlash(saved.emp_id);
      resetForm();
    } catch (err) {
      toast("danger", "Could not save employee", errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async (e: Employee) => {
    const next: EmploymentStatus = e.employment_status === "Active" ? "Termed" : "Active";
    setBusy((s) => new Set(s).add(e.emp_id));
    try {
      const saved = await setEmploymentStatus(e.emp_id, next);
      setRoster((r) => r.map((x) => (x.emp_id === saved.emp_id ? saved : x)));
      toast(next === "Termed" ? "warning" : "success", next === "Termed" ? "Marked Termed" : "Reactivated", `${e.full_name} (${e.emp_id})`);
    } catch (err) {
      toast("danger", "Could not update status", errMsg(err));
    } finally {
      setBusy((s) => {
        const n = new Set(s);
        n.delete(e.emp_id);
        return n;
      });
    }
  };

  const errCls = (k: keyof FormState) => (formErrors[k] ? "border-danger focus:border-danger focus:ring-danger/20" : "");

  return (
    <div className="space-y-6">
      {/* Form */}
      <Card>
        <CardHeader
          title={editing ? `Update / Reassign ${editing}` : "Add / Update Employee"}
          subtitle="Saving an existing Emp ID updates it. Change the supervisor to reassign."
          icon={UserPlus}
          actions={
            isAdmin && (
              <>
                <Button variant="secondary" icon={FileDown} onClick={doExport} loading={exporting} disabled={loading || !roster.length}>
                  Export roster
                </Button>
                <Button variant="primary" icon={FileSpreadsheet} onClick={() => setImportOpen(true)}>
                  Import from Excel
                </Button>
              </>
            )
          }
        />
        <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="lg:col-span-1">
            <Field label="Emp ID *">
              <input
                value={form.emp_id}
                onChange={(e) => set("emp_id", e.target.value)}
                disabled={!!editing}
                placeholder="NB1007"
                className={cn(inputClass, "font-mono uppercase", errCls("emp_id"))}
              />
            </Field>
            {formErrors.emp_id && <p className="mt-1 text-[11px] text-danger">{formErrors.emp_id}</p>}
          </div>
          <div className="lg:col-span-2">
            <Field label="Full name *">
              <input value={form.full_name} onChange={(e) => set("full_name", e.target.value)} placeholder="Full name" className={cn(inputClass, errCls("full_name"))} />
            </Field>
            {formErrors.full_name && <p className="mt-1 text-[11px] text-danger">{formErrors.full_name}</p>}
          </div>
          <div className="lg:col-span-1">
            <Field label="Department *">
              <input list="nb-departments" value={form.department} onChange={(e) => set("department", e.target.value)} placeholder="RCM" className={cn(inputClass, errCls("department"))} />
              <datalist id="nb-departments">
                {departments.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </Field>
            {formErrors.department && <p className="mt-1 text-[11px] text-danger">{formErrors.department}</p>}
          </div>
          <div className="lg:col-span-1">
            <Field label="Supervisor email *">
              <input
                list="nb-supervisors"
                value={form.supervisor_email}
                onChange={(e) => set("supervisor_email", e.target.value)}
                placeholder="sup.rcm@nimblebite.com"
                className={cn(inputClass, errCls("supervisor_email"))}
              />
              <datalist id="nb-supervisors">
                {supervisorOptions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
            {formErrors.supervisor_email && <p className="mt-1 text-[11px] text-danger">{formErrors.supervisor_email}</p>}
          </div>
          <div className="lg:col-span-1">
            <Field label="Shift *">
              <select value={form.shift_type} onChange={(e) => set("shift_type", e.target.value)} className={inputClass}>
                {SHIFTS.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </Field>
          </div>
          <div className="flex items-center justify-end gap-2 sm:col-span-2 lg:col-span-6">
            {editing && (
              <Button type="button" variant="ghost" icon={X} onClick={resetForm}>
                Cancel edit
              </Button>
            )}
            <Button type="submit" icon={Save} loading={saving} disabled={!isAdmin}>
              {editing ? "Save changes" : "Save employee"}
            </Button>
          </div>
        </form>
      </Card>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* Roster table */}
      <Card>
        <CardHeader
          title="Employee Roster"
          subtitle={`${counts.Active} active · ${counts.Termed} termed`}
          icon={Users}
          actions={
            <>
              <div className="flex rounded-lg border border-line bg-canvas p-0.5">
                {(["all", "Active", "Termed"] as StatusFilter[]).map((s) => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={cn(
                      "rounded-md px-2.5 py-1 text-xs font-medium",
                      statusFilter === s ? "bg-white text-primary shadow-sm ring-1 ring-line" : "text-slate-500 hover:text-zinc-800"
                    )}
                  >
                    {s === "all" ? "All" : s} <span className="text-slate-400">{counts[s]}</span>
                  </button>
                ))}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search roster…" className={cn(inputClass, "w-56 pl-8")} />
              </div>
              <Button variant="secondary" icon={RefreshCw} onClick={load} disabled={loading}>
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
                <th className={th}>Shift</th>
                <th className={th}>Status</th>
                <th className={cn(th, "text-right")}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <SkeletonRows rows={6} cols={7} />
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Users}
                      title={roster.length ? "No matching employees" : "Roster is empty"}
                      description={roster.length ? "Try a different search or filter." : "Add employees above or import an Excel sheet."}
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((e) => {
                  const termed = e.employment_status === "Termed";
                  return (
                    <tr
                      key={e.emp_id}
                      className={cn("border-b border-line last:border-0 hover:bg-slate-50/60", flash === e.emp_id && "flash-row", termed && "bg-slate-50/50")}
                      onAnimationEnd={() => flash === e.emp_id && setFlash(null)}
                    >
                      <td className={cn(td, "font-mono text-xs font-semibold text-zinc-900")}>{e.emp_id}</td>
                      <td className={cn(td, "font-medium", termed ? "text-slate-400 line-through" : "text-zinc-900")}>{e.full_name}</td>
                      <td className={td}>{e.department}</td>
                      <td className={cn(td, "text-xs text-slate-500")}>{e.supervisor_email}</td>
                      <td className={td}>
                        <Badge tone={e.shift_type === "Night" ? "primary" : "info"}>{e.shift_type}</Badge>
                      </td>
                      <td className={td}>
                        <Badge tone={termed ? "danger" : "success"} dot>
                          {e.employment_status}
                        </Badge>
                      </td>
                      <td className={cn(td, "text-right")}>
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="ghost" icon={Pencil} onClick={() => startEdit(e)}>
                            Edit
                          </Button>
                          <Button
                            size="sm"
                            variant={termed ? "secondary" : "ghost"}
                            icon={termed ? RotateCcw : UserX}
                            loading={busy.has(e.emp_id)}
                            onClick={() => toggleStatus(e)}
                            className={cn("w-[120px]", termed ? "text-emerald-700" : "text-rose-600 hover:bg-rose-50")}
                          >
                            {termed ? "Reactivate" : "Mark Termed"}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Excel import is Admin-only: the modal is never mounted for other roles. */}
      {isAdmin && importOpen && (
        <ExcelImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          existingIds={new Set(roster.map((r) => r.emp_id))}
          onImported={() => load()}
        />
      )}
    </div>
  );
}
