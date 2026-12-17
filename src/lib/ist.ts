/** All "today" logic in NimbleBites runs on India Standard Time. */
export const IST_TZ = "Asia/Kolkata";
export const CUTOFF_HOUR = 23; // 11:00 PM IST hard cutoff
export const CUTOFF_LABEL = "11:00 PM IST";

export interface ISTInfo {
  /** YYYY-MM-DD in IST — used as booking_date_key */
  dateKey: string;
  hours: number;
  minutes: number;
  seconds: number;
  /** e.g. "02:47:09 PM" */
  timeLabel: string;
  /** e.g. "Wed, 16 Dec 2026" */
  dateLabel: string;
}

const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

const timeFmt = new Intl.DateTimeFormat("en-US", {
  timeZone: IST_TZ,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});

const dateFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: IST_TZ,
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function getIST(date: Date = new Date()): ISTInfo {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(date)) p[part.type] = part.value;
  return {
    dateKey: `${p.year}-${p.month}-${p.day}`,
    hours: Number(p.hour),
    minutes: Number(p.minute),
    seconds: Number(p.second),
    timeLabel: timeFmt.format(date),
    dateLabel: dateFmt.format(date),
  };
}

/** Today's booking_date_key in IST (YYYY-MM-DD). */
export function todayISTKey(): string {
  return getIST().dateKey;
}

export function isPastCutoff(info: ISTInfo): boolean {
  return info.hours >= CUTOFF_HOUR;
}

/** "2h 13m" until the IST cutoff (or null if already past). */
export function timeToCutoff(info: ISTInfo): string | null {
  const nowSec = info.hours * 3600 + info.minutes * 60 + info.seconds;
  const diff = CUTOFF_HOUR * 3600 - nowSec;
  if (diff <= 0) return null;
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m ${diff % 60}s`;
}

export function formatISTTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: IST_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** Add (or subtract) whole days to a YYYY-MM-DD key. Timezone-safe (pure calendar math). */
export function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/** "Thu, 17 Dec 2026" for a YYYY-MM-DD key. */
export function formatDateKey(key: string): string {
  if (!key) return "—";
  const [y, m, d] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, d)));
}
