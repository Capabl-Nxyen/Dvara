// All timestamps are stored as TIMESTAMPTZ (UTC) in PostgreSQL and rendered in IST (+05:30).

const IST_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET = "+05:30";

export const GRID_START_HOUR = 6; // 06:00 IST
export const GRID_END_HOUR = 23; // 23:00 IST

export function todayIstDate(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: IST_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "12";
  const d = parts.find((p) => p.type === "day")?.value ?? "29";
  return `${y}-${m}-${d}`;
}

export function addDaysIst(dateStr: string, days: number): string {
  const dt = new Date(`${dateStr}T12:00:00${IST_OFFSET}`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return todayIstDate(dt);
}

/** Convert an IST wall-clock date ("YYYY-MM-DD") and time ("HH:MM") into a UTC ISO string. */
export function istToIso(dateStr: string, hhmm: string): string {
  const normalized = hhmm.length === 5 ? `${hhmm}:00` : hhmm;
  const parsed = new Date(`${dateStr}T${normalized}${IST_OFFSET}`);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid IST date/time: ${dateStr} ${hhmm}`);
  }
  return parsed.toISOString();
}

export function getDayBoundsIso(dateStr: string): { dayStartIso: string; dayEndIso: string } {
  return {
    dayStartIso: istToIso(dateStr, "06:00"),
    dayEndIso: istToIso(dateStr, "23:00"),
  };
}

export function formatIstTime(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function formatIstDateLabel(dateStr: string): string {
  const dt = new Date(`${dateStr}T12:00:00${IST_OFFSET}`);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(dt);
}

export function formatIstRange(startsIso: string, endsIso: string): string {
  return `${formatIstTime(startsIso)}–${formatIstTime(endsIso)} IST`;
}

export function minutesFromGridStart(iso: string, dateStr: string): number {
  const startMs = new Date(istToIso(dateStr, `${String(GRID_START_HOUR).padStart(2, "0")}:00`)).getTime();
  return (new Date(iso).getTime() - startMs) / 60_000;
}

export function isSameDayIst(iso: string, dateStr: string): boolean {
  return todayIstDate(new Date(iso)) === dateStr;
}
