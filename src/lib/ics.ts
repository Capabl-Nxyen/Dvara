import type { BookingView } from "./types";

function toIcsUtc(iso: string): string {
  return new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

/** Generate an RFC 5545 .ics calendar invite with a 30-minute reminder. */
export function buildBookingIcs(booking: BookingView): string {
  const dtStamp = toIcsUtc(new Date().toISOString());
  const dtStart = toIcsUtc(booking.startsAt);
  const dtEnd = toIcsUtc(booking.endsAt);
  const descParts = [
    `Purpose: ${booking.purpose}`,
    `Faculty in charge: ${booking.facultyName ?? "—"}`,
    `Estimated charges: Rs ${booking.costEstimateInr.toLocaleString("en-IN")}`,
  ];
  if (booking.keyCode) {
    descParts.push(`Key code: ${booking.keyCode} (collect at Security Desk with ID card)`);
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//SlotLock//Campus Room Register//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${booking.id}@slotlock.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${dtStart}`,
    `DTEND:${dtEnd}`,
    `SUMMARY:${escapeIcs(`${booking.roomName} — ${booking.purpose}`)}`,
    `LOCATION:${escapeIcs(`${booking.roomName}, ${booking.roomLocation}`)}`,
    `DESCRIPTION:${escapeIcs(descParts.join("\n"))}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT30M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcs(`Collect key for ${booking.roomName} with ID card`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.join("\r\n")}\r\n`;
}
