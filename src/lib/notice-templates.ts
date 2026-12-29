import type { NoticeKind } from "./types";

/** Detects a standalone 6-digit key code inside notice text. */
export function containsKeyCode(text: string): boolean {
  return /\b\d{6}\b/.test(text);
}

/**
 * Guarantees a notice never leaks a 6-digit key code.
 * Strips any standalone 6-digit sequence before storing or sending.
 */
export function sanitizeNoticeText(text: string): string {
  return text.replace(/\b\d{6}\b/g, "[redacted]").trim();
}

export function buildNoticePayload(notice: {
  id: string;
  kind: NoticeKind;
  bookingId: string | null;
  text: string;
  createdAt: string;
}): {
  text: string;
  content: string;
  kind: NoticeKind;
  noticeId: string;
  bookingId: string | null;
  createdAt: string;
} {
  const safeText = sanitizeNoticeText(notice.text);
  return {
    text: safeText,
    content: safeText,
    kind: notice.kind,
    noticeId: notice.id,
    bookingId: notice.bookingId,
    createdAt: notice.createdAt,
  };
}

export function noticeTargetPath(kind: NoticeKind, bookingId: string | null): string {
  if (!bookingId) return "/bookings";
  if (kind === "request_made") {
    return `/requests?focus=${encodeURIComponent(bookingId)}`;
  }
  return `/bookings?focus=${encodeURIComponent(bookingId)}`;
}

export function formatNoticeText(
  kind: NoticeKind,
  ctx: {
    roomName: string;
    when: string;
    purpose: string;
    reason?: string | null;
    newRoomName?: string;
    studentName?: string;
  }
): string {
  const reasonSuffix = ctx.reason?.trim() ? ` Reason: ${ctx.reason.trim()}` : "";
  switch (kind) {
    case "request_made":
      return `New room request for ${ctx.roomName} (${ctx.when}) — "${ctx.purpose}"${ctx.studentName ? ` by ${ctx.studentName}` : ""}.`;
    case "approved":
      return `Approved: ${ctx.roomName} (${ctx.when}) for "${ctx.purpose}". Open your pass to view the key code.`;
    case "rejected":
      return `Rejected: ${ctx.roomName} (${ctx.when}) for "${ctx.purpose}".${reasonSuffix}`;
    case "expired":
      return `Expired: ${ctx.roomName} (${ctx.when}) received no faculty response and the slot was freed.`;
    case "released":
      return `Released by admin: ${ctx.roomName} (${ctx.when}) for "${ctx.purpose}".${reasonSuffix}`;
    case "moved":
      return `Moved: "${ctx.purpose}" (${ctx.when}) moved from ${ctx.roomName} to ${ctx.newRoomName ?? "another room"}. Your key code stays the same.${reasonSuffix}`;
    case "strike_added":
      return `Strike added for ${ctx.roomName} (${ctx.when}).${reasonSuffix}`;
    case "key_overdue":
      return `Key overdue: ${ctx.roomName} key (${ctx.when}) has not been returned to Security Desk.`;
  }
}
