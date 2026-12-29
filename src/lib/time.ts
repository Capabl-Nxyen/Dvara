// Pure time helpers: UTC TIMESTAMPTZ stored in PostgreSQL, Asia/Kolkata (+05:30) rendered at UI.

const IST_TIMEZONE = "Asia/Kolkata";
const IST_OFFSET = "+05:30";

export const GRID_START_HOUR = 8; // 8:00 am IST
export const GRID_END_HOUR = 22; // 10:00 pm IST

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

export function getIstDateRange(startDateStr: string, count = 7): string[] {
  return Array.from({ length: count }, (_, i) => addDaysIst(startDateStr, i));
}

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
    dayStartIso: istToIso(dateStr, "08:00"),
    dayEndIso: istToIso(dateStr, "22:00"),
  };
}

export function formatIstTime24(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

export function formatIstTime12(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  })
    .format(new Date(iso))
    .replace("AM", "am")
    .replace("PM", "pm");
}

export function formatIstRange12(startsIso: string, endsIso: string): string {
  return `${formatIstTime12(startsIso)}–${formatIstTime12(endsIso)}`;
}

export function formatIstDayShort(dateStr: string): { weekday: string; dayNum: string; month: string } {
  const dt = new Date(`${dateStr}T12:00:00${IST_OFFSET}`);
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: IST_TIMEZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).formatToParts(dt);
  return {
    weekday: parts.find((p) => p.type === "weekday")?.value ?? "",
    dayNum: parts.find((p) => p.type === "day")?.value ?? "",
    month: parts.find((p) => p.type === "month")?.value ?? "",
  };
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

export function minutesFromGridStart(iso: string, dateStr: string): number {
  const startMs = new Date(istToIso(dateStr, "08:00")).getTime();
  return (new Date(iso).getTime() - startMs) / 60_000;
}

export function getIstParts(isoOrDate: string | Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dayOfWeek: number; // 0=Sun..6=Sat
} {
  const dt = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  const shifted = new Date(dt.getTime() + 5.5 * 60 * 60_000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    dayOfWeek: shifted.getUTCDay(),
  };
}

export function formatTimeRemaining(targetIso: string, nowMs = Date.now()): string {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  if (diffMs <= 0) return "Expired";
  const mins = Math.ceil(diffMs / 60_000);
  if (mins < 60) return `${mins} min left`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m left` : `${hrs}h left`;
}
