import { formatIstDateLabel, formatIstRange12, todayIstDate } from "./time";
import type { BookingView } from "./types";

function getAppBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && !configured.includes("localhost") && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return configured ? configured.replace(/\/$/, "") : "http://localhost:3005";
}

export function isValidShareUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function buildFacultyRequestUrl(bookingId: string): string {
  return `${getAppBaseUrl()}/requests?focus=${encodeURIComponent(bookingId)}`;
}

export function buildNudgeWhatsAppUrl(booking: BookingView, signedUrl?: string): string {
  const dateLabel = formatIstDateLabel(todayIstDate(new Date(booking.startsAt)));
  const timeRange = formatIstRange12(booking.startsAt, booking.endsAt);
  const link = signedUrl || buildFacultyRequestUrl(booking.id);
  const name = booking.facultyName ?? "Professor";
  const signOff = `${booking.userName}${booking.rollNo ? ` (${booking.rollNo})` : ""}`;

  const text = [
    `Hi ${name},`,
    ``,
    `I've requested ${booking.roomName} on ${dateLabel} from ${timeRange} for ${booking.purpose}. Could you please approve it when you get a chance?`,
    ``,
    link,
    ``,
    `Thanks,`,
    signOff,
  ].join("\n");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildNudgeMailtoUrl(booking: BookingView, signedUrl?: string): string {
  const dateLabel = formatIstDateLabel(todayIstDate(new Date(booking.startsAt)));
  const timeRange = formatIstRange12(booking.startsAt, booking.endsAt);
  const link = signedUrl || buildFacultyRequestUrl(booking.id);
  const name = booking.facultyName ?? "Professor";
  const subject = `Room request: ${booking.roomName}, ${dateLabel} (${timeRange})`;
  const body = [
    `Hi ${name},`,
    ``,
    `I've requested ${booking.roomName} (${booking.roomLocation}) on ${dateLabel} from ${timeRange} for ${booking.purpose}.`,
    `Could you please review and approve it when you get a chance?`,
    ``,
    link,
    ``,
    `Thanks,`,
    `${booking.userName}${booking.rollNo ? ` (${booking.rollNo})` : ""}`,
    booking.department,
  ].join("\n");
  const to = booking.facultyEmail ? encodeURIComponent(booking.facultyEmail) : "";
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
