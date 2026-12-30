import type { PoolClient } from "pg";
import { query, withTransaction } from "./db";
import { buildNoticePayload, sanitizeNoticeText } from "./notice-templates";
import type { NoticeKind, NoticeView } from "./types";

export const MAX_WEBHOOK_ATTEMPTS = 3;
export const WEBHOOK_TIMEOUT_MS = 3_000;

interface NoticeRow {
  id: string;
  recipient_id: string;
  booking_id: string | null;
  kind: NoticeKind;
  text: string;
  created_at: string;
  read_at: string | null;
  sent_at: string | null;
  attempts: number;
}

function mapNotice(row: NoticeRow): NoticeView {
  return {
    id: row.id,
    recipientId: row.recipient_id,
    bookingId: row.booking_id,
    kind: row.kind,
    text: row.text,
    createdAt: new Date(row.created_at).toISOString(),
    readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
    sentAt: row.sent_at ? new Date(row.sent_at).toISOString() : null,
    attempts: row.attempts,
  };
}

/**
 * Inserts a notice inside the SAME database transaction as the state change.
 * If the transaction rolls back, the notice disappears with it.
 * Never stores a 6-digit key code.
 */
export async function insertNoticeInTx(
  client: PoolClient,
  input: {
    recipientId: string;
    bookingId: string | null;
    kind: NoticeKind;
    text: string;
  }
): Promise<NoticeView> {
  const safeText = sanitizeNoticeText(input.text);
  const res = await client.query<NoticeRow>(
    `INSERT INTO notices (recipient_id, booking_id, kind, text)
     VALUES ($1, $2, $3, $4)
     RETURNING id, recipient_id, booking_id, kind, text, created_at, read_at, sent_at, attempts`,
    [input.recipientId, input.bookingId, input.kind, safeText]
  );
  return mapNotice(res.rows[0]);
}

export async function listNoticesForUser(recipientId: string, limit = 50): Promise<NoticeView[]> {
  const res = await query<NoticeRow>(
    `SELECT id, recipient_id, booking_id, kind, text, created_at, read_at, sent_at, attempts
     FROM notices
     WHERE recipient_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [recipientId, limit]
  );
  return res.rows.map(mapNotice);
}

export async function countUnreadNotices(recipientId: string): Promise<number> {
  const res = await query<{ c: number }>(
    `SELECT count(*)::int AS c FROM notices WHERE recipient_id = $1 AND read_at IS NULL`,
    [recipientId]
  );
  return res.rows[0]?.c ?? 0;
}

export async function markNoticeRead(recipientId: string, noticeId: string): Promise<NoticeView | null> {
  const res = await query<NoticeRow>(
    `UPDATE notices
     SET read_at = COALESCE(read_at, now())
     WHERE id = $1 AND recipient_id = $2
     RETURNING id, recipient_id, booking_id, kind, text, created_at, read_at, sent_at, attempts`,
    [noticeId, recipientId]
  );
  return res.rows[0] ? mapNotice(res.rows[0]) : null;
}

export async function markAllNoticesRead(recipientId: string): Promise<number> {
  const res = await query(
    `UPDATE notices SET read_at = now() WHERE recipient_id = $1 AND read_at IS NULL`,
    [recipientId]
  );
  return res.rowCount ?? 0;
}

/**
 * Optional webhook delivery (NOTIFY_WEBHOOK_URL).
 * Runs after the HTTP response via Next.js after(). Never throws and never fails a booking request.
 * Retries unsent notices up to 3 attempts with a 3-second timeout each.
 */
export async function flushPendingNotices(opts?: {
  limit?: number;
  webhookUrl?: string;
}): Promise<{ attempted: number; sent: number; failed: number }> {
  const webhookUrl = opts?.webhookUrl ?? process.env.NOTIFY_WEBHOOK_URL;
  if (!webhookUrl || !webhookUrl.trim()) {
    return { attempted: 0, sent: 0, failed: 0 };
  }

  const limit = opts?.limit ?? 10;
  let claimed: NoticeView[] = [];
  try {
    claimed = await withTransaction(async (client) => {
      const res = await client.query<NoticeRow>(
        `SELECT id, recipient_id, booking_id, kind, text, created_at, read_at, sent_at, attempts
         FROM notices
         WHERE sent_at IS NULL AND attempts < $1
         ORDER BY created_at ASC
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [MAX_WEBHOOK_ATTEMPTS, limit]
      );
      if (res.rows.length === 0) return [];
      const ids = res.rows.map((r) => r.id);
      await client.query(
        `UPDATE notices SET attempts = attempts + 1 WHERE id = ANY($1::uuid[])`,
        [ids]
      );
      return res.rows.map((r) => mapNotice({ ...r, attempts: r.attempts + 1 }));
    });
  } catch {
    return { attempted: 0, sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  for (const notice of claimed) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildNoticePayload(notice)),
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));

      if (res.ok) {
        await query(`UPDATE notices SET sent_at = now() WHERE id = $1`, [notice.id]).catch(() => {});
        sent += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }
  return { attempted: claimed.length, sent, failed };
}
