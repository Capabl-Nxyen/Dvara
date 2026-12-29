import { formatIstDateLabel, formatIstRange, todayIstDate } from "./time";
import type { AllocationView, BookingView, Resource } from "./types";

function getAppBaseUrl(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
}

export function buildBookingWhatsAppUrl(booking: BookingView): string {
  const resources = booking.allocations.map((a) => a.resourceName).join(" + ");
  const dateLabel = formatIstDateLabel(todayIstDate(new Date(booking.startsAt)));
  const statusLabel = booking.status.replace("_", " ").toUpperCase();
  const baseUrl = getAppBaseUrl();

  const lines = [
    `*SlotLock Booking — ${statusLabel}*`,
    `Facility: ${resources}`,
    `When: ${dateLabel}, ${formatIstRange(booking.startsAt, booking.endsAt)}`,
    `Purpose: ${booking.purpose}${booking.teamTag ? ` (${booking.teamTag})` : ""}`,
    `Booked by: ${booking.userName}`,
    `Ref: ${booking.id.slice(0, 8)}`,
    `Live schedule: ${baseUrl}`,
  ];

  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}

export function buildDailyDigestWhatsAppUrl(
  resource: Resource,
  dateIst: string,
  allocations: AllocationView[]
): string {
  const active = allocations
    .filter((a) => ["held", "confirmed", "checked_in", "maintenance"].includes(a.status))
    .sort((a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());

  const dateLabel = formatIstDateLabel(dateIst);
  const baseUrl = getAppBaseUrl();

  const lines = [
    `*SlotLock Daily Ledger: ${resource.name}*`,
    `Date: ${dateLabel} (IST) | ${resource.locationLabel}`,
    "",
  ];

  if (active.length === 0) {
    lines.push("All slots are currently FREE.");
  } else {
    for (const a of active) {
      const buf = a.bufferMinutes > 0 ? ` (+${a.bufferMinutes}m reset)` : "";
      lines.push(`• ${formatIstRange(a.startsAt, a.endsAt)}${buf} — ${a.status.toUpperCase()}: ${a.purpose}`);
    }
  }

  lines.push("", `Book/verify live (no DM holds): ${baseUrl}`);
  return `https://wa.me/?text=${encodeURIComponent(lines.join("\n"))}`;
}
