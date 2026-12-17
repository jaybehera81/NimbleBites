"use client";

import { CircleAlert, Download, FileSpreadsheet, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { useApp } from "@/lib/app-context";
import { importLeaves } from "@/lib/data";
import { addDaysKey, formatDateKey } from "@/lib/ist";
import { cellToString, downloadCsv, mapHeaders, parseDateCell, readSheetRaw } from "@/lib/sheet";
import { errMsg } from "@/lib/supabase";
import type { Employee, Leave } from "@/lib/types";
import { Badge, Button, Modal, cn, td, th } from "./ui";

/** Leave can be uploaded for today and the next 7 days. */
export const LEAVE_DAYS_AHEAD = 7;

const COLUMNS = ["emp_id", "emp_name", "leave_date"] as const;
const ALIASES: Record<string, string[]> = {
  emp_id: ["empid", "employeeid", "employeecode", "empcode", "id"],
  emp_name: ["empname", "name", "fullname", "employeename"],
  leave_date: ["leavedate", "date", "leave", "leaveon", "dateofleave"],
};

interface Row {
  line: number;
  emp_id: string;
  name: string;
  date: string | null;
  rawDate: string;
  errors: string[];
}

export function LeaveImportModal({
  open,
  onClose,
  team,
  todayKey,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  /** Active employees the current user may mark on leave. */
  team: Employee[];
  todayKey: string;
  onImported: () => void;
}) {
  const { toast } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);

  const lastKey = addDaysKey(todayKey, LEAVE_DAYS_AHEAD);
  const byId = new Map(team.map((e) => [e.emp_id.toUpperCase(), e]));
  const valid = rows.filter((r) => r.errors.length === 0);

  const template = () => {
    const sample = team.slice(0, 2);
    const t1 = addDaysKey(todayKey, 1);
    const t2 = addDaysKey(todayKey, 2);
    const lines = ["emp_id,emp_name,leave_date"];
    if (sample[0]) lines.push(`${sample[0].emp_id},${sample[0].full_name},${t1}`, `${sample[0].emp_id},${sample[0].full_name},${t2}`);
    if (sample[1]) lines.push(`${sample[1].emp_id},${sample[1].full_name},${t1}`);
    downloadCsv("nimblebites_leave_tracker.csv", lines.join("\r\n"));
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setRows([]);
    setParseError(null);
    setParsing(true);
    try {
      const sheet = await readSheetRaw(file);
      const found = mapHeaders(sheet, COLUMNS, ALIASES, ["emp_id", "leave_date"]);
      if (!found) throw new Error("Columns needed: emp_id, emp_name, leave_date");
      const { headerRow, map } = found;
      const body = sheet
        .slice(headerRow + 1)
        .map((r, i) => ({ r, line: headerRow + 2 + i }))
        .filter(({ r }) => r.some((c) => cellToString(c) !== ""));
      if (!body.length) throw new Error("No rows found.");
      if (body.length > 5000) throw new Error("Max 5,000 rows.");

      const seen = new Set<string>();
      setRows(
        body.map(({ r, line }) => {
          const errors: string[] = [];
          const emp_id = cellToString(r[map.emp_id]).toUpperCase();
          const rawName = "emp_name" in map ? cellToString(r[map.emp_name]) : "";
          const rawDateCell = r[map.leave_date];
          const date = parseDateCell(rawDateCell);
          const emp = byId.get(emp_id);
          if (!emp_id) errors.push("Emp ID missing");
          else if (!emp) errors.push("Not in your active team");
          if (!date) errors.push("Invalid date");
          else if (date < todayKey) errors.push("Past date");
          else if (date > lastKey) errors.push(`Only up to ${formatDateKey(lastKey)}`);
          const k = `${emp_id}|${date}`;
          if (!errors.length && seen.has(k)) errors.push("Duplicate");
          seen.add(k);
          return { line, emp_id, name: emp?.full_name ?? rawName, date, rawDate: cellToString(rawDateCell), errors };
        })
      );
    } catch (e) {
      setParseError(errMsg(e));
    } finally {
      setParsing(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = async () => {
    if (!valid.length) return;
    setSaving(true);
    try {
      const leaves: Leave[] = valid.map((r) => {
        const emp = byId.get(r.emp_id)!;
        return { emp_id: emp.emp_id, employee_name: emp.full_name, supervisor_email: emp.supervisor_email, leave_date: r.date! };
      });
      const { saved, cancelled } = await importLeaves(leaves);
      toast("success", `${saved} leave day${saved === 1 ? "" : "s"} saved`, cancelled ? `${cancelled} booking${cancelled === 1 ? "" : "s"} cancelled` : undefined);
      onImported();
      onClose();
    } catch (e) {
      toast("danger", "Leave upload failed", errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      size="lg"
      title="Import leave"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button icon={Upload} onClick={save} loading={saving} disabled={!valid.length}>
            Save {valid.length || ""}
          </Button>
        </>
      }
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          {["emp_id", "emp_name", "leave_date"].map((c) => (
            <code key={c} className="mr-1 rounded bg-slate-100 px-1 py-0.5 text-[11px] text-zinc-700">
              {c}
            </code>
          ))}
          · {formatDateKey(todayKey)} – {formatDateKey(lastKey)}
        </p>
        <Button variant="ghost" size="sm" icon={Download} onClick={template}>
          Template
        </Button>
      </div>

      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files?.[0]);
        }}
        className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-canvas px-6 py-6 text-center hover:border-primary/50"
      >
        <FileSpreadsheet className="h-7 w-7 text-primary" />
        <p className="mt-2 text-sm font-medium text-zinc-800">{parsing ? "Reading…" : fileName ?? ".xlsx or .csv"}</p>
        <input ref={fileRef} type="file" accept=".xlsx,.csv" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      {parseError && (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-danger-soft px-3 py-2 text-sm text-rose-800">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> {parseError}
        </div>
      )}

      {rows.length > 0 && (
        <div className="mt-4 max-h-[300px] overflow-auto rounded-xl border border-line">
          <table className="w-full">
            <thead className="sticky top-0 border-b border-line bg-canvas">
              <tr>
                <th className={th}>Emp ID</th>
                <th className={th}>Name</th>
                <th className={th}>Leave date</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.line} className={cn("border-b border-line last:border-0", r.errors.length > 0 && "bg-rose-50/60")}>
                  <td className={cn(td, "py-2 font-mono text-xs")}>{r.emp_id || "—"}</td>
                  <td className={cn(td, "py-2 text-xs")}>{r.name || "—"}</td>
                  <td className={cn(td, "py-2 text-xs")}>{r.date ? formatDateKey(r.date) : r.rawDate || "—"}</td>
                  <td className={cn(td, "py-2 text-right text-xs")}>
                    {r.errors.length ? <span className="text-rose-700">{r.errors.join("; ")}</span> : <Badge tone="info">OK</Badge>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
