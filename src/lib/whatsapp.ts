import { formatIstDateLabel, formatIstRange12, todayIstDate } from "./time";
import type { BookingView } from "./types";

function getAppBaseUrl(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3005";
}

export function buildFacultyRequestUrl(bookingId: string): string {
  return `${getAppBaseUrl()}/requests?focus=${encodeURIComponent(bookingId)}`;
}

export function buildNudgeWhatsAppUrl(booking: BookingView, signedUrl?: string): string {
  const dateLabel = formatIstDateLabel(todayIstDate(new Date(booking.startsAt)));
  const link = signedUrl || buildFacultyRequestUrl(booking.id);
  const text = [
    `Hello ${booking.facultyName ?? "Professor"},`,
    `Gentle reminder to review my room booking request:`,
    `${booking.roomName} · ${dateLabel}, ${formatIstRange12(booking.startsAt, booking.endsAt)}`,
    `Purpose: ${booking.purpose}`,
    `Student: ${booking.userName}${booking.rollNo ? ` (${booking.rollNo})` : ""}`,
    signedUrl
      ? `Approve or reject (no login needed): ${link}`
      : `Approve or reject (faculty login required): ${link}`,
  ].join("\n");
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildNudgeMailtoUrl(booking: BookingView, signedUrl?: string): string {
  const dateLabel = formatIstDateLabel(todayIstDate(new Date(booking.startsAt)));
  const link = signedUrl || buildFacultyRequestUrl(booking.id);
  const subject = `Room booking approval needed: ${booking.roomName} (${dateLabel})`;
  const body = [
    `Hello ${booking.facultyName ?? "Professor"},`,
    ``,
    `Could you please review my room booking request?`,
    `Room: ${booking.roomName} (${booking.roomLocation})`,
    `When: ${dateLabel}, ${formatIstRange12(booking.startsAt, booking.endsAt)}`,
    `Purpose: ${booking.purpose}`,
    `Student: ${booking.userName}${booking.rollNo ? ` (${booking.rollNo})` : ""}, ${booking.department}`,
    ``,
    signedUrl ? `Open request (no login needed):` : `Open request (requires faculty login):`,
    link,
  ].join("\n");
  const to = booking.facultyEmail ? encodeURIComponent(booking.facultyEmail) : "";
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
