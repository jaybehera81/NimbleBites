"use client";

import { CircleAlert, CircleCheck, Download, FileSpreadsheet, ShieldCheck, Upload, Users } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useApp } from "@/lib/app-context";
import { upsertAppRolesBulk, upsertEmployeesBulk } from "@/lib/data";
import { errMsg } from "@/lib/supabase";
import { ROLES, type AppRole, type Employee, type Role, type ShiftType, type EmploymentStatus } from "@/lib/types";
import { Badge, Button, Modal, cn, td, th } from "./ui";

type Mode = "employees" | "users";

interface ParsedRow<T> {
  line: number; // spreadsheet row number (1-based, as Excel shows it)
  data: T;
  errors: string[];
  isUpdate: boolean;
}

// ------------------------------------------------------------- column specs
const EMP_COLUMNS = ["emp_id", "full_name", "department", "supervisor_email", "shift_type", "employment_status"] as const;
const USER_COLUMNS = ["user_email", "full_name", "role"] as const;

/** Accepted header spellings (normalised: lower-case, letters/digits only). */
const ALIASES: Record<string, string[]> = {
  emp_id: ["empid", "employeeid", "employeecode", "empcode", "id"],
  full_name: ["fullname", "name", "employeename", "username"],
  department: ["department", "dept", "team"],
  supervisor_email: ["supervisoremail", "supervisor", "manageremail", "manager"],
  shift_type: ["shifttype", "shift"],
  employment_status: ["employmentstatus", "status"],
  user_email: ["useremail", "email", "emailid", "mail"],
  role: ["role", "approle", "access"],
};

const TEMPLATES: Record<Mode, string> = {
  employees: [
    EMP_COLUMNS.join(","),
    "NB3001,Asha Menon,RCM,sup.rcm@nimblebite.com,Night,Active",
    "NB3002,Rohit Das,Operations,sup.ops@nimblebite.com,Mid,Active",
  ].join("\r\n"),
  users: [
    USER_COLUMNS.join(","),
    "sup.finance@nimblebite.com,Finance Lead,Supervisor",
    "cafe2@nimblebite.com,Cafeteria Desk 2,Cafeteria",
  ].join("\r\n"),
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

/** Minimal RFC-4180 CSV parser (quoted fields, escaped quotes, CRLF). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

async function readSheet(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return parseCsv(await file.text());
  if (name.endsWith(".xlsx")) {
    const { default: readXlsxFile } = await import("read-excel-file");
    const rows = await readXlsxFile(file);
    return rows.map((r) => r.map(cellToString));
  }
  throw new Error("Unsupported file type. Please upload .xlsx or .csv (re-save old .xls files as .xlsx).");
}

/** Locate the header row (first 10 rows) and map each required column to an index. */
function mapHeaders(rows: string[][], columns: readonly string[]) {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const headers = rows[r].map((h) => norm(cellToString(h)));
    const map: Record<string, number> = {};
    for (const col of columns) {
      const candidates = [norm(col), ...(ALIASES[col] ?? [])];
      const idx = headers.findIndex((h) => candidates.includes(h));
      if (idx !== -1) map[col] = idx;
    }
    const required = columns.filter((c) => c !== "employment_status" && c !== "shift_type");
    if (required.every((c) => c in map)) return { headerRow: r, map };
  }
  return null;
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

// =========================================================================
export function ExcelImportModal({
  open,
  onClose,
  existingIds,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  existingIds: Set<string>;
  onImported: () => void;
}) {
  const { persona, personas, refreshPersonas, toast } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<Mode>("employees");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [empRows, setEmpRows] = useState<ParsedRow<Employee>[]>([]);
  const [userRows, setUserRows] = useState<ParsedRow<AppRole>[]>([]);
  const [showOnlyErrors, setShowOnlyErrors] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const isAdmin = persona.role === "Admin";
  const rows: ParsedRow<Employee | AppRole>[] = mode === "employees" ? empRows : userRows;
  const valid = rows.filter((r) => r.errors.length === 0);
  const invalid = rows.length - valid.length;
  const updates = valid.filter((r) => r.isUpdate).length;
  const visible = showOnlyErrors ? rows.filter((r) => r.errors.length) : rows;

  const reset = () => {
    setFileName(null);
    setParseError(null);
    setEmpRows([]);
    setUserRows([]);
    setProgress(null);
    setShowOnlyErrors(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    reset();
  };

  const downloadTemplate = () => {
    const blob = new Blob(["﻿" + TEMPLATES[mode]], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = mode === "employees" ? "nimblebites_employee_template.csv" : "nimblebites_app_users_template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    reset();
    setFileName(file.name);
    if (file.size > 5 * 1024 * 1024) {
      setParseError("File is larger than 5 MB. Split it into smaller sheets.");
      return;
    }
    setParsing(true);
    try {
      const sheet = await readSheet(file);
      const columns = mode === "employees" ? EMP_COLUMNS : USER_COLUMNS;
      const found = mapHeaders(sheet, columns);
      if (!found) {
        throw new Error(
          `Could not find the header row. Required columns: ${columns
            .filter((c) => c !== "employment_status" && c !== "shift_type")
            .join(", ")}. Download the template for the exact format.`
        );
      }
      const { headerRow, map } = found;
      const get = (r: string[], col: string) => (col in map ? cellToString(r[map[col]]) : "");
      const body = sheet.slice(headerRow + 1).map((r, i) => ({ r, line: headerRow + 2 + i }));
      const nonEmpty = body.filter(({ r }) => r.some((c) => cellToString(c) !== ""));
      if (!nonEmpty.length) throw new Error("The sheet has headers but no data rows.");
      if (nonEmpty.length > 10000) throw new Error("Max 10,000 rows per import.");

      const seen = new Map<string, number>();
      if (mode === "employees") {
        setEmpRows(
          nonEmpty.map(({ r, line }) => {
            const errors: string[] = [];
            const emp_id = get(r, "emp_id").toUpperCase();
            const full_name = get(r, "full_name");
            const department = get(r, "department");
            const supervisor_email = get(r, "supervisor_email").toLowerCase();
            const shiftRaw = get(r, "shift_type") || "Night";
            const statusRaw = get(r, "employment_status") || "Active";
            const shift_type = titleCase(shiftRaw) as ShiftType;
            const employment_status = (/^(term|inactive|left)/i.test(statusRaw) ? "Termed" : titleCase(statusRaw)) as EmploymentStatus;

            if (!emp_id) errors.push("Emp ID missing");
            else if (!/^[A-Z0-9_-]+$/.test(emp_id)) errors.push("Emp ID has invalid characters");
            if (!full_name) errors.push("Name missing");
            if (!department) errors.push("Department missing");
            if (!EMAIL_RE.test(supervisor_email)) errors.push("Invalid supervisor email");
            if (shift_type !== "Night" && shift_type !== "Mid") errors.push(`Shift must be Night or Mid (got "${shiftRaw}")`);
            if (employment_status !== "Active" && employment_status !== "Termed")
              errors.push(`Status must be Active or Termed (got "${statusRaw}")`);
            if (emp_id && seen.has(emp_id)) errors.push(`Duplicate of row ${seen.get(emp_id)}`);
            else if (emp_id) seen.set(emp_id, line);

            return {
              line,
              errors,
              isUpdate: existingIds.has(emp_id),
              data: { emp_id, full_name, department, supervisor_email, shift_type, employment_status },
            };
          })
        );
      } else {
        const knownEmails = new Set(personas.map((p) => p.email.toLowerCase()));
        setUserRows(
          nonEmpty.map(({ r, line }) => {
            const errors: string[] = [];
            const user_email = get(r, "user_email").toLowerCase();
            const full_name = get(r, "full_name");
            const roleRaw = get(r, "role");
            const role = ROLES.find((x) => x.toLowerCase() === roleRaw.toLowerCase()) as Role | undefined;
            if (!EMAIL_RE.test(user_email)) errors.push("Invalid email");
            if (!full_name) errors.push("Name missing");
            if (!role) errors.push(`Role must be Admin, Supervisor or Cafeteria (got "${roleRaw}")`);
            if (user_email && seen.has(user_email)) errors.push(`Duplicate of row ${seen.get(user_email)}`);
            else if (user_email) seen.set(user_email, line);
            return {
              line,
              errors,
              isUpdate: knownEmails.has(user_email),
              data: { user_email, full_name, role: role ?? "Supervisor" },
            };
          })
        );
      }
    } catch (e) {
      setParseError(errMsg(e));
    } finally {
      setParsing(false);
    }
  };

  const runImport = async () => {
    // Defence in depth: the modal is only mounted for Admin, but re-check before writing.
    if (!isAdmin) {
      toast("danger", "Only Admin can import data");
      return;
    }
    if (!valid.length) return;
    setImporting(true);
    setProgress({ done: 0, total: valid.length });
    try {
      const onProgress = (done: number, total: number) => setProgress({ done, total });
      const n =
        mode === "employees"
          ? await upsertEmployeesBulk(empRows.filter((r) => !r.errors.length).map((r) => r.data), onProgress)
          : await upsertAppRolesBulk(userRows.filter((r) => !r.errors.length).map((r) => r.data), onProgress);
      toast(
        "success",
        `Imported ${n} ${mode === "employees" ? "employees" : "app users"}`,
        invalid ? `${invalid} invalid row(s) were skipped.` : undefined
      );
      if (mode === "users") await refreshPersonas();
      onImported();
      onClose();
    } catch (e) {
      toast("danger", "Import failed", errMsg(e));
    } finally {
      setImporting(false);
    }
  };

  const pct = progress ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <Modal
      open={open}
      onClose={importing ? () => undefined : onClose}
      size="xl"
      title="Import from Excel"
      subtitle="Bulk add or update records from an .xlsx or .csv file. Existing IDs / emails are updated."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={importing}>
            Cancel
          </Button>
          <Button icon={Upload} onClick={runImport} loading={importing} disabled={!valid.length || !isAdmin}>
            {importing && progress ? `Importing ${pct}%` : `Import ${valid.length} valid row${valid.length === 1 ? "" : "s"}`}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex rounded-lg border border-line bg-canvas p-0.5">
          {(
            [
              ["employees", "Employee Roster", Users],
              ["users", "App Users & Roles", ShieldCheck],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => switchMode(id)}
              disabled={importing}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium",
                mode === id ? "bg-white text-primary shadow-sm ring-1 ring-line" : "text-slate-500 hover:text-zinc-800"
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
        <Button variant="ghost" size="sm" icon={Download} onClick={downloadTemplate}>
          Download template
        </Button>
      </div>

      <p className="mb-3 text-xs text-slate-500">
        Columns:{" "}
        {(mode === "employees" ? EMP_COLUMNS : USER_COLUMNS).map((c) => (
          <code key={c} className="mr-1 rounded bg-slate-100 px-1 py-0.5 text-[11px] text-zinc-700">
            {c}
          </code>
        ))}
        {mode === "employees" && " · shift_type defaults to Night, employment_status to Active."}
      </p>

      {/* Drop zone */}
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files?.[0]);
        }}
        className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-canvas px-6 py-8 text-center transition-colors hover:border-primary/50 hover:bg-primary-soft/30"
      >
        <FileSpreadsheet className="h-8 w-8 text-primary" />
        <p className="mt-2 text-sm font-medium text-zinc-800">{fileName ?? "Drop your .xlsx / .csv here, or click to browse"}</p>
        <p className="text-xs text-slate-500">{parsing ? "Reading file…" : "Max 5 MB · 10,000 rows"}</p>
        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
          className="hidden"
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </label>

      {parseError && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-danger-soft px-3 py-2 text-sm text-rose-800">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {parseError}
        </div>
      )}

      {importing && progress && (
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}

      {rows.length > 0 && (
        <div className="mt-5">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Badge tone="success">
              <CircleCheck className="h-3 w-3" /> {valid.length} valid
            </Badge>
            {valid.length - updates > 0 && <Badge tone="info">{valid.length - updates} new</Badge>}
            {updates > 0 && <Badge tone="primary">{updates} update existing</Badge>}
            {invalid > 0 && (
              <Badge tone="danger">
                <CircleAlert className="h-3 w-3" /> {invalid} with errors (will be skipped)
              </Badge>
            )}
            {invalid > 0 && (
              <label className="ml-auto flex items-center gap-1.5 text-xs text-slate-600">
                <input type="checkbox" checked={showOnlyErrors} onChange={(e) => setShowOnlyErrors(e.target.checked)} />
                Show only errors
              </label>
            )}
          </div>
          <div className="max-h-[320px] overflow-auto rounded-xl border border-line">
            <table className="w-full">
              <thead className="sticky top-0 border-b border-line bg-canvas">
                <tr>
                  <th className={th}>Row</th>
                  {(mode === "employees" ? ["Emp ID", "Name", "Dept", "Supervisor", "Shift", "Status"] : ["Email", "Name", "Role"]).map((h) => (
                    <th key={h} className={th}>
                      {h}
                    </th>
                  ))}
                  <th className={th}>Result</th>
                </tr>
              </thead>
              <tbody>
                {visible.slice(0, 500).map((r) => {
                  const d = r.data as unknown as Record<string, string>;
                  const cols = mode === "employees" ? EMP_COLUMNS : USER_COLUMNS;
                  return (
                    <tr key={r.line} className={cn("border-b border-line last:border-0", r.errors.length > 0 && "bg-rose-50/60")}>
                      <td className={cn(td, "py-2 font-mono text-xs text-slate-400")}>{r.line}</td>
                      {cols.map((c) => (
                        <td key={c} className={cn(td, "py-2 text-xs")}>
                          {d[c] || <span className="text-slate-300">—</span>}
                        </td>
                      ))}
                      <td className={cn(td, "py-2 text-xs")}>
                        {r.errors.length ? (
                          <span className="text-rose-700">{r.errors.join("; ")}</span>
                        ) : (
                          <Badge tone={r.isUpdate ? "primary" : "info"}>{r.isUpdate ? "Update" : "New"}</Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {visible.length > 500 && <p className="mt-1 text-[11px] text-slate-400">Showing first 500 of {visible.length} rows.</p>}
        </div>
      )}
    </Modal>
  );
}
