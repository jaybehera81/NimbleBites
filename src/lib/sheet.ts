/** Shared .xlsx / .csv reading helpers for the import dialogs. */

export const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

export function cellToString(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

/** Minimal RFC-4180 CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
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

/** Read the first sheet as rows of raw cells (Date objects kept for date cells). */
export async function readSheetRaw(file: File): Promise<unknown[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return parseCsv(await file.text());
  if (name.endsWith(".xlsx")) {
    const { default: readXlsxFile } = await import("read-excel-file");
    return (await readXlsxFile(file)) as unknown[][];
  }
  throw new Error("Unsupported file type. Please upload .xlsx or .csv (re-save old .xls files as .xlsx).");
}

export async function readSheet(file: File): Promise<string[][]> {
  return (await readSheetRaw(file)).map((r) => r.map(cellToString));
}

/** Find the header row (within the first 10 rows) and map each wanted column to its index. */
export function mapHeaders(
  rows: unknown[][],
  columns: readonly string[],
  aliases: Record<string, string[]>,
  required: readonly string[]
): { headerRow: number; map: Record<string, number> } | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const headers = rows[r].map((h) => norm(cellToString(h)));
    const map: Record<string, number> = {};
    for (const col of columns) {
      const candidates = [norm(col), ...(aliases[col] ?? [])];
      const idx = headers.findIndex((h) => candidates.includes(h));
      if (idx !== -1) map[col] = idx;
    }
    if (required.every((c) => c in map)) return { headerRow: r, map };
  }
  return null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function key(y: number, m: number, d: number): string | null {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Parse a date cell into YYYY-MM-DD. Accepts Excel date cells, Excel serial numbers,
 * 2026-12-18, 18-12-2026, 18/12/2026, 18.12.2026 and 18-Dec-2026 / 18 Dec 2026.
 * Day-first (Indian format) for ambiguous dd/mm values.
 */
export function parseDateCell(v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    return key(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
  }
  if (typeof v === "number") {
    if (v < 20000 || v > 80000) return null; // Excel serial day range (1954–2119)
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    return dt.toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return key(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/);
  if (m) return key(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3,})[-\s,]*(\d{2,4})$/);
  if (m) {
    const mon = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mon === -1) return null;
    return key(m[3].length === 2 ? 2000 + +m[3] : +m[3], mon + 1, +m[1]);
  }
  if (/^\d+(\.\d+)?$/.test(s)) return parseDateCell(Number(s));
  return null;
}

export function downloadCsv(fileName: string, csv: string) {
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
