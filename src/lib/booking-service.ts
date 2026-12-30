import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { createApprovalToken } from "./approval-token";
import { estimateBookingCost } from "./cost";
import { getPgErrorCode, getPgErrorDetail, isPgExclusionViolation, isPgUniqueViolation, query, withTransaction } from "./db";
import { evaluateStrikes, MAX_OPEN_REQUESTS, STRIKE_LIMIT } from "./guardrails";
import {
  evaluateKeyWindow,
  generateKeyCode,
  getApprovalExpiryIso,
  getKeyValidityWindow,
  isKeyOverdue,
  MAX_WRONG_KEY_ATTEMPTS,
} from "./key-custody";
import { canTransition, type TransitionActor } from "./state-machine";
import { formatNoticeText } from "./notice-templates";
import { countUnreadNotices, insertNoticeInTx } from "./notices";
import { formatIstRange12, formatIstTime12, getDayBoundsIso, istToIso, todayIstDate } from "./time";
import type {
  AuditLogEntry,
  BookingStatus,
  BookingView,
  ConflictAlternative,
  ConflictPayload,
  CostBreakdown,
  DoorSignData,
  FacultySummary,
  FreeSlot,
  NavCounts,
  Room,
  RoomAllocationView,
  RoomCondition,
  RoomRibbonData,
  SessionUser,
  StrikeRecord,
  StudentStanding,
} from "./types";

export class SlotLockError extends Error {
  status: number;
  payload: ConflictPayload | { error: string };

  constructor(status: number, payload: ConflictPayload | { error: string }) {
    super(payload.error);
    this.status = status;
    this.payload = payload;
  }
}

const SYSTEM_ACTOR: SessionUser = {
  id: "11111111-1111-4111-8111-111111111103",
  email: "admin@example.org",
  fullName: "System Scheduler (Lazy)",
  rollNo: null,
  role: "admin",
  department: "System",
};

interface RoomRow {
  id: string;
  slug: string;
  name: string;
  location_label: string;
  capacity: number;
  has_projector: boolean;
  buffer_minutes: number;
  is_operational: boolean;
  status_note: string | null;
}

function mapRoom(row: RoomRow): Room {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    locationLabel: row.location_label,
    capacity: row.capacity,
    hasProjector: row.has_projector,
    bufferMinutes: row.buffer_minutes,
    isOperational: row.is_operational,
    statusNote: row.status_note,
  };
}

interface BookingRow {
  id: string;
  room_id: string;
  room_name: string;
  room_location: string;
  room_capacity: number;
  room_has_projector: boolean;
  user_id: string;
  user_name: string;
  user_email: string;
  roll_no: string | null;
  department: string;
  faculty_id: string | null;
  faculty_name: string | null;
  faculty_email: string | null;
  starts_at: string;
  ends_at: string;
  av_needed: boolean;
  cost_estimate_inr: number;
  cost_breakdown: CostBreakdown | null;
  status: BookingStatus;
  hold_expires_at: string | null;
  purpose: string;
  decision_reason: string | null;
  decided_at: string | null;
  nudge_count: number;
  last_nudged_at: string | null;
  key_code: string | null;
  key_valid_from: string | null;
  key_valid_until: string | null;
  key_failed_attempts: number;
  key_locked: boolean;
  key_issued_at: string | null;
  key_returned_at: string | null;
  room_condition: RoomCondition | null;
  condition_note: string | null;
  created_at: string;
  updated_at: string;
}

function mapBooking(row: BookingRow, overdueRooms?: Map<string, { endsAt: string; userName: string }>): BookingView {
  const startsAt = new Date(row.starts_at).toISOString();
  const endsAt = new Date(row.ends_at).toISOString();
  const overdue = isKeyOverdue(row.status, endsAt);
  const roomOverdue = overdueRooms?.get(row.room_id);
  const overdueWarning =
    roomOverdue && (row.status === "confirmed" || row.status === "held") && !overdue
      ? `Previous key for ${row.room_name} is still out (ended ${formatIstTime12(roomOverdue.endsAt)}). Check with Security Desk.`
      : null;

  return {
    id: row.id,
    roomId: row.room_id,
    roomName: row.room_name,
    roomLocation: row.room_location,
    roomCapacity: row.room_capacity,
    roomHasProjector: row.room_has_projector,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    rollNo: row.roll_no,
    department: row.department,
    facultyId: row.faculty_id,
    facultyName: row.faculty_name,
    facultyEmail: row.faculty_email,
    startsAt,
    endsAt,
    avNeeded: row.av_needed,
    costEstimateInr: row.cost_estimate_inr,
    costBreakdown: row.cost_breakdown ?? null,
    status: row.status,
    holdExpiresAt: row.hold_expires_at ? new Date(row.hold_expires_at).toISOString() : null,
    purpose: row.purpose,
    decisionReason: row.decision_reason,
    decidedAt: row.decided_at ? new Date(row.decided_at).toISOString() : null,
    nudgeCount: row.nudge_count,
    lastNudgedAt: row.last_nudged_at ? new Date(row.last_nudged_at).toISOString() : null,
    keyCode: row.key_code,
    keyValidFrom: row.key_valid_from ? new Date(row.key_valid_from).toISOString() : null,
    keyValidUntil: row.key_valid_until ? new Date(row.key_valid_until).toISOString() : null,
    keyFailedAttempts: row.key_failed_attempts,
    keyLocked: row.key_locked,
    keyIssuedAt: row.key_issued_at ? new Date(row.key_issued_at).toISOString() : null,
    keyReturnedAt: row.key_returned_at ? new Date(row.key_returned_at).toISOString() : null,
    roomCondition: row.room_condition,
    conditionNote: row.condition_note,
    isOverdue: overdue,
    overdueWarning,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

const BOOKING_SELECT = `
  SELECT b.id, a.resource_id AS room_id, r.name AS room_name, r.location_label AS room_location,
         r.capacity AS room_capacity, r.has_projector AS room_has_projector,
         b.user_id, u.full_name AS user_name, u.email AS user_email, b.roll_no, b.department,
         b.faculty_id, f.full_name AS faculty_name, f.email AS faculty_email,
         b.starts_at, b.ends_at, b.av_needed, b.cost_estimate_inr, b.cost_breakdown,
         b.status, b.hold_expires_at, b.purpose, b.decision_reason, b.decided_at,
         b.nudge_count, b.last_nudged_at,
         b.key_code, b.key_valid_from, b.key_valid_until, b.key_failed_attempts, b.key_locked,
         b.key_issued_at, b.key_returned_at, b.room_condition, b.condition_note,
         b.created_at, b.updated_at
  FROM bookings b
  JOIN booking_allocations a ON a.booking_id = b.id
  JOIN resources r ON r.id = a.resource_id
  JOIN users u ON u.id = b.user_id
  LEFT JOIN users f ON f.id = b.faculty_id
`;

async function writeAudit(
  actorName: string,
  actorRole: string,
  actorId: string | null,
  action: string,
  detail: string,
  opts?: {
    resourceId?: string | null;
    bookingId?: string | null;
    sqlstate?: string | null;
    metadata?: Record<string, unknown>;
    client?: PoolClient;
  }
): Promise<void> {
  const exec = opts?.client ? opts.client.query.bind(opts.client) : query;
  await exec(
    `INSERT INTO audit_logs (actor_id, actor_name, actor_role, action, resource_id, booking_id, sqlstate, detail, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      actorId,
      actorName,
      actorRole,
      action,
      opts?.resourceId ?? null,
      opts?.bookingId ?? null,
      opts?.sqlstate ?? null,
      detail,
      JSON.stringify(opts?.metadata ?? {}),
    ]
  );
}

/**
 * Single authoritative transition executor backed by src/lib/state-machine.ts.
 * Every move is validated against ALLOWED_TRANSITIONS, updates both bookings &
 * booking_allocations atomically, and writes an audit_logs entry.
 */
async function executeTransitionInTx(
  client: PoolClient,
  opts: {
    bookingId: string;
    to: BookingStatus;
    actor: TransitionActor;
    actorUser: SessionUser;
    reason?: string | null;
    extraSetSql?: string;
    extraParams?: unknown[];
    auditAction?: string;
    auditDetail?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<{ bookingId: string; from: BookingStatus; roomId: string; purpose: string; userId: string }> {
  const curRes = await client.query<{
    id: string;
    status: BookingStatus;
    purpose: string;
    user_id: string;
    resource_id: string;
    room_name: string;
  }>(
    `SELECT b.id, b.status, b.purpose, b.user_id, a.resource_id, r.name AS room_name
     FROM bookings b
     JOIN booking_allocations a ON a.booking_id = b.id
     JOIN resources r ON r.id = a.resource_id
     WHERE b.id = $1
     FOR UPDATE OF b`,
    [opts.bookingId]
  );

  const cur = curRes.rows[0];
  if (!cur) {
    throw new SlotLockError(404, { error: "Booking not found." });
  }

  const check = canTransition(cur.status, opts.to, opts.actor);
  if (!check.allowed) {
    throw new SlotLockError(cur.status === opts.to ? 409 : cur.status === "held" || cur.status === "confirmed" || cur.status === "key_out" ? 403 : 409, {
      error: check.reason ?? `Cannot move from ${cur.status} to ${opts.to}.`,
      code: "INVALID_TRANSITION",
    });
  }

  const params: unknown[] = [opts.bookingId, opts.to, cur.status];
  let setClause = `status = $2, updated_at = now()`;
  if (opts.extraSetSql && opts.extraParams) {
    // Callers pass placeholders starting at $4
    setClause += `, ${opts.extraSetSql}`;
    params.push(...opts.extraParams);
  }

  const updated = await client.query(
    `UPDATE bookings SET ${setClause} WHERE id = $1 AND status = $3`,
    params
  );
  if (updated.rowCount === 0) {
    throw new SlotLockError(409, {
      error: `Booking status changed concurrently; please refresh.`,
      code: "INVALID_TRANSITION",
    });
  }

  await client.query(`UPDATE booking_allocations SET status = $2 WHERE booking_id = $1`, [
    opts.bookingId,
    opts.to,
  ]);

  await writeAudit(
    opts.actorUser.fullName,
    opts.actor,
    opts.actor === "system" ? null : opts.actorUser.id,
    opts.auditAction ?? `booking.${cur.status}_to_${opts.to}`,
    opts.auditDetail ??
      `${cur.room_name} ("${cur.purpose}"): ${cur.status} → ${opts.to}${opts.reason ? ` (${opts.reason})` : ""}`,
    {
      resourceId: cur.resource_id,
      bookingId: cur.id,
      metadata: { from: cur.status, to: opts.to, reason: opts.reason ?? null, ...(opts.metadata ?? {}) },
      client,
    }
  );

  return {
    bookingId: cur.id,
    from: cur.status,
    roomId: cur.resource_id,
    purpose: cur.purpose,
    userId: cur.user_id,
  };
}

/** Lazy expiry for stale faculty approvals, uncollected keys (no-show -> 1 strike), and overdue key notices. */
export async function runLazyExpiryInTx(client: PoolClient): Promise<{
  expiredHoldIds: string[];
  noShowIds: string[];
  overdueNoticeCount: number;
}> {
  const staleHolds = await client.query<{
    id: string;
    user_id: string;
    purpose: string;
    starts_at: string;
    ends_at: string;
    room_name: string;
  }>(
    `SELECT b.id, b.user_id, b.purpose, b.starts_at, b.ends_at, r.name AS room_name
     FROM bookings b
     JOIN booking_allocations a ON a.booking_id = b.id
     JOIN resources r ON r.id = a.resource_id
     WHERE b.status = 'held' AND b.hold_expires_at < now()
     FOR UPDATE OF b SKIP LOCKED`
  );
  const expiredHoldIds: string[] = [];
  for (const row of staleHolds.rows) {
    await executeTransitionInTx(client, {
      bookingId: row.id,
      to: "expired",
      actor: "system",
      actorUser: SYSTEM_ACTOR,
      extraSetSql: `decision_reason = 'Expired with no faculty response'`,
      extraParams: [],
      auditAction: "approval.expired",
    });
    const when = formatIstRange12(new Date(row.starts_at).toISOString(), new Date(row.ends_at).toISOString());
    await insertNoticeInTx(client, {
      recipientId: row.user_id,
      bookingId: row.id,
      kind: "expired",
      text: formatNoticeText("expired", { roomName: row.room_name, when, purpose: row.purpose }),
    });
    expiredHoldIds.push(row.id);
  }

  const missedKeys = await client.query<{
    id: string;
    user_id: string;
    purpose: string;
    starts_at: string;
    ends_at: string;
    room_name: string;
  }>(
    `SELECT b.id, b.user_id, b.purpose, b.starts_at, b.ends_at, r.name AS room_name
     FROM bookings b
     JOIN booking_allocations a ON a.booking_id = b.id
     JOIN resources r ON r.id = a.resource_id
     WHERE b.status = 'confirmed' AND b.key_valid_until IS NOT NULL AND b.key_valid_until < now()
     FOR UPDATE OF b SKIP LOCKED`
  );
  const noShowIds: string[] = [];
  for (const row of missedKeys.rows) {
    await executeTransitionInTx(client, {
      bookingId: row.id,
      to: "no_show",
      actor: "system",
      actorUser: SYSTEM_ACTOR,
      extraSetSql: `decision_reason = 'Key not collected within 20 min of start'`,
      extraParams: [],
      auditAction: "key.no_show",
    });
    const strikeReason = `No-show: key not collected within 20 min for "${row.purpose}"`;
    await client.query(
      `INSERT INTO strikes (user_id, booking_id, reason) VALUES ($1, $2, $3)`,
      [row.user_id, row.id, strikeReason]
    );
    const when = formatIstRange12(new Date(row.starts_at).toISOString(), new Date(row.ends_at).toISOString());
    await insertNoticeInTx(client, {
      recipientId: row.user_id,
      bookingId: row.id,
      kind: "strike_added",
      text: formatNoticeText("strike_added", {
        roomName: row.room_name,
        when,
        purpose: row.purpose,
        reason: strikeReason,
      }),
    });
    await writeAudit("System Scheduler (Lazy)", "system", null, "strike.issued", `Strike issued for no-show on "${row.purpose}".`, {
      bookingId: row.id,
      metadata: { userId: row.user_id, cause: "no_show" },
      client,
    });
    noShowIds.push(row.id);
  }

  // Lazy key-overdue notices (deduplicated per recipient + booking)
  const overdueRes = await client.query<{
    id: string;
    user_id: string;
    resource_id: string;
    room_name: string;
    purpose: string;
    starts_at: string;
    ends_at: string;
  }>(
    `SELECT b.id, b.user_id, a.resource_id, r.name AS room_name, b.purpose, b.starts_at, b.ends_at
     FROM bookings b
     JOIN booking_allocations a ON a.booking_id = b.id
     JOIN resources r ON r.id = a.resource_id
     WHERE b.status = 'key_out' AND b.ends_at + interval '15 minutes' < now()`
  );
  let overdueNoticeCount = 0;
  for (const ov of overdueRes.rows) {
    const ovWhen = formatIstRange12(new Date(ov.starts_at).toISOString(), new Date(ov.ends_at).toISOString());
    const existingSelf = await client.query(
      `SELECT 1 FROM notices WHERE recipient_id = $1 AND booking_id = $2 AND kind = 'key_overdue' LIMIT 1`,
      [ov.user_id, ov.id]
    );
    if (existingSelf.rowCount === 0) {
      await insertNoticeInTx(client, {
        recipientId: ov.user_id,
        bookingId: ov.id,
        kind: "key_overdue",
        text: formatNoticeText("key_overdue", { roomName: ov.room_name, when: ovWhen, purpose: ov.purpose }),
      });
      overdueNoticeCount += 1;
    }

    const nextRes = await client.query<{
      id: string;
      user_id: string;
      purpose: string;
      starts_at: string;
      ends_at: string;
    }>(
      `SELECT b.id, b.user_id, b.purpose, b.starts_at, b.ends_at
       FROM bookings b
       JOIN booking_allocations a ON a.booking_id = b.id
       WHERE a.resource_id = $1
         AND b.id <> $2
         AND b.status IN ('held', 'confirmed')
         AND b.ends_at > $3::timestamptz
       ORDER BY b.starts_at ASC
       LIMIT 1`,
      [ov.resource_id, ov.id, ov.ends_at]
    );
    const next = nextRes.rows[0];
    if (next) {
      const existingNext = await client.query(
        `SELECT 1 FROM notices WHERE recipient_id = $1 AND booking_id = $2 AND kind = 'key_overdue' LIMIT 1`,
        [next.user_id, next.id]
      );
      if (existingNext.rowCount === 0) {
        const nextWhen = formatIstRange12(new Date(next.starts_at).toISOString(), new Date(next.ends_at).toISOString());
        await insertNoticeInTx(client, {
          recipientId: next.user_id,
          bookingId: next.id,
          kind: "key_overdue",
          text: `Key overdue: previous key for ${ov.room_name} (ended ${formatIstTime12(new Date(ov.ends_at).toISOString())}) is still out before your booking (${nextWhen}). Check with Security Desk.`,
        });
        overdueNoticeCount += 1;
      }
    }
  }

  return { expiredHoldIds, noShowIds, overdueNoticeCount };
}

export async function runLazySweep(): Promise<{
  expiredHoldIds: string[];
  noShowIds: string[];
  overdueNoticeCount: number;
  ranAt: string;
}> {
  const res = await withTransaction((client) => runLazyExpiryInTx(client));
  return { ...res, ranAt: new Date().toISOString() };
}

/**
 * In DEMO_MODE === 'true', the first request of a new IST day OR after 60 idle minutes
 * automatically resets demo bookings under an advisory transaction lock.
 * The HTTP endpoint POST /api/admin/reset-demo remains strictly admin-only.
 */
let lastCheckedIstDate = "";
let lastTouchMs = 0;
function getDemoResetThrottleMs(): number {
  const raw = process.env.DEMO_RESET_THROTTLE_MS;
  if (raw !== undefined && raw !== "") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return 60_000;
}

export async function ensureDailyDemoReset(): Promise<void> {
  if (process.env.DEMO_MODE !== "true") return;
  const today = todayIstDate();
  const nowMs = Date.now();
  const throttleMs = getDemoResetThrottleMs();
  // Avoid querying demo_meta on every rapid click within throttle window of the same day
  if (throttleMs > 0 && lastCheckedIstDate === today && nowMs - lastTouchMs < throttleMs) return;

  try {
    const check = await query<{ value: string; idle_minutes: number }>(
      `SELECT value, EXTRACT(EPOCH FROM (now() - last_active_at)) / 60.0 AS idle_minutes
       FROM demo_meta WHERE key = 'last_reset_ist_date'`
    );
    const row = check.rows[0];
    const needsReset = !row || row.value !== today || Number(row.idle_minutes) >= 60;

    if (!needsReset) {
      lastCheckedIstDate = today;
      lastTouchMs = nowMs;
      // Atomic DB guard ensures last_active_at is written at most once per minute across instances
      await query(
        `UPDATE demo_meta
         SET last_active_at = now()
         WHERE key = 'last_reset_ist_date'
           AND last_active_at < now() - interval '60 seconds'`
      ).catch(() => {});
      return;
    }

    await withTransaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('slotlock:reset-rooms'))`);
      const inner = await client.query<{ value: string; idle_minutes: number }>(
        `SELECT value, EXTRACT(EPOCH FROM (now() - last_active_at)) / 60.0 AS idle_minutes
         FROM demo_meta WHERE key = 'last_reset_ist_date'`
      );
      const innerRow = inner.rows[0];
      if (innerRow && innerRow.value === today && Number(innerRow.idle_minutes) < 60) {
        return;
      }
      await resetDemoDataInTx(client, SYSTEM_ACTOR, "demo.idle_auto_reset");
    });
    lastCheckedIstDate = today;
    lastTouchMs = nowMs;
  } catch {
    // Non-fatal if demo_meta table isn't migrated yet
  }
}

export async function getNavCounts(user: SessionUser): Promise<NavCounts> {
  const [reqRes, bookRes, deskRes, notices] = await Promise.all([
    user.role === "faculty"
      ? query<{ c: number }>(`SELECT count(*)::int AS c FROM bookings WHERE faculty_id = $1 AND status = 'held'`, [user.id])
      : query<{ c: number }>(`SELECT count(*)::int AS c FROM bookings WHERE status = 'held'`),
    query<{ c: number }>(
      `SELECT count(*)::int AS c FROM bookings WHERE user_id = $1 AND status IN ('held', 'confirmed', 'key_out')`,
      [user.id]
    ),
    query<{ c: number }>(`SELECT count(*)::int AS c FROM bookings WHERE status IN ('confirmed', 'key_out')`),
    countUnreadNotices(user.id).catch(() => 0),
  ]);
  return {
    requests: reqRes.rows[0]?.c ?? 0,
    bookings: bookRes.rows[0]?.c ?? 0,
    desk: deskRes.rows[0]?.c ?? 0,
    notices,
  };
}

/** Public read-only door sign for /room/[slug]: NO names, NO roll numbers, NO emails. */
export async function getDoorSign(roomParam: string): Promise<DoorSignData | null> {
  await ensureDailyDemoReset();
  await runLazySweep().catch(() => {});

  const decoded = decodeURIComponent(roomParam).trim().toLowerCase();
  const slugified = decoded.replace(/\s+/g, "-");
  const roomRes = await query<RoomRow>(
    `SELECT id, slug, name, location_label, capacity, has_projector, buffer_minutes, is_operational, status_note
     FROM resources
     WHERE lower(slug) = $1 OR lower(name) = $2
     LIMIT 1`,
    [slugified, decoded]
  );
  if (!roomRes.rows[0]) return null;
  const room = mapRoom(roomRes.rows[0]);

  const nowIso = new Date().toISOString();
  const todayIst = todayIstDate();
  const { dayEndIso } = getDayBoundsIso(todayIst);

  const allocRes = await query<{
    starts_at: string;
    ends_at: string;
    purpose: string;
    status: BookingStatus;
  }>(
    `SELECT a.starts_at, a.ends_at, b.purpose, a.status
     FROM booking_allocations a
     JOIN bookings b ON b.id = a.booking_id
     WHERE a.resource_id = $1
       AND a.status IN ('held', 'confirmed', 'key_out', 'maintenance')
       AND a.effective_until > $2::timestamptz
     ORDER BY a.starts_at ASC
     LIMIT 6`,
    [room.id, nowIso]
  );

  const nowMs = Date.now();
  const activeNow = allocRes.rows.find(
    (a) => new Date(a.starts_at).getTime() <= nowMs && new Date(a.ends_at).getTime() > nowMs
  );
  const nextUp = allocRes.rows.find((a) => new Date(a.starts_at).getTime() > nowMs);

  let state: DoorSignData["state"] = "free";
  let headline: string;
  if (activeNow) {
    if (activeNow.status === "maintenance") {
      state = "blocked";
      headline = `Blocked until ${formatIstTime12(new Date(activeNow.ends_at).toISOString())}`;
    } else {
      state = "in_use";
      headline = `In use until ${formatIstTime12(new Date(activeNow.ends_at).toISOString())}`;
    }
  } else if (nextUp) {
    state = "free";
    const nextStart = new Date(nextUp.starts_at).toISOString();
    const sameDay = todayIstDate(new Date(nextStart)) === todayIst;
    headline = sameDay
      ? `Free until ${formatIstTime12(nextStart)}`
      : `Free until ${formatIstTime12(dayEndIso)}`;
  } else {
    state = "free";
    headline = `Free until ${formatIstTime12(dayEndIso)}`;
  }

  const upcoming = allocRes.rows
    .filter((a) => todayIstDate(new Date(a.starts_at)) === todayIst || new Date(a.starts_at).getTime() <= nowMs)
    .slice(0, 3)
    .map((a) => ({
      startsAt: new Date(a.starts_at).toISOString(),
      endsAt: new Date(a.ends_at).toISOString(),
      purpose: a.purpose,
      status: a.status,
    }));

  return {
    room,
    state,
    headline,
    upcoming,
    checkedAt: nowIso,
  };
}

export async function listRooms(): Promise<Room[]> {
  const res = await query<RoomRow>(
    `SELECT id, slug, name, location_label, capacity, has_projector, buffer_minutes, is_operational, status_note
     FROM resources ORDER BY name ASC`
  );
  return res.rows.map(mapRoom);
}

export async function listFaculty(): Promise<FacultySummary[]> {
  const res = await query<{ id: string; full_name: string; email: string; department: string }>(
    `SELECT id, full_name, email, department FROM users WHERE role = 'faculty' ORDER BY full_name ASC`
  );
  return res.rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    department: r.department,
  }));
}

function computeFreeRanges(
  dateIst: string,
  allocations: RoomAllocationView[],
  nowMs = Date.now()
): { freeRanges: FreeSlot[]; nextFreeHour: FreeSlot | null } {
  const { dayStartIso, dayEndIso } = getDayBoundsIso(dateIst);
  const startBound = new Date(dayStartIso).getTime();
  const endBound = new Date(dayEndIso).getTime();

  const busy = allocations
    .filter((a) => ["held", "confirmed", "key_out", "maintenance"].includes(a.status))
    .map((a) => ({
      s: Math.max(startBound, new Date(a.startsAt).getTime()),
      e: Math.min(endBound, new Date(a.effectiveUntil).getTime()),
    }))
    .filter((x) => x.e > x.s)
    .sort((a, b) => a.s - b.s);

  // Merge overlapping busy windows
  const merged: Array<{ s: number; e: number }> = [];
  for (const b of busy) {
    const last = merged[merged.length - 1];
    if (last && b.s <= last.e) {
      last.e = Math.max(last.e, b.e);
    } else {
      merged.push({ ...b });
    }
  }

  const freeRanges: FreeSlot[] = [];
  let cursor = startBound;
  for (const b of merged) {
    if (b.s > cursor) {
      const startsAt = new Date(cursor).toISOString();
      const endsAt = new Date(b.s).toISOString();
      freeRanges.push({ startsAt, endsAt, label: formatIstRange12(startsAt, endsAt) });
    }
    cursor = Math.max(cursor, b.e);
  }
  if (cursor < endBound) {
    const startsAt = new Date(cursor).toISOString();
    const endsAt = new Date(endBound).toISOString();
    freeRanges.push({ startsAt, endsAt, label: formatIstRange12(startsAt, endsAt) });
  }

  // Pick next free 1-hour slot starting at the next upcoming half-hour (never in the past)
  const nextHalfHourMs = Math.ceil(nowMs / 1_800_000) * 1_800_000;
  const earliestAllowedMs = Math.max(startBound, nextHalfHourMs);
  let nextFreeHour: FreeSlot | null = null;
  for (const fr of freeRanges) {
    const fs = new Date(fr.startsAt).getTime();
    const fe = new Date(fr.endsAt).getTime();
    const candStart = Math.max(fs, earliestAllowedMs);
    if (candStart + 3_600_000 <= fe) {
      const startsAt = new Date(candStart).toISOString();
      const endsAt = new Date(candStart + 3_600_000).toISOString();
      nextFreeHour = { startsAt, endsAt, label: formatIstRange12(startsAt, endsAt) };
      break;
    }
  }

  return { freeRanges, nextFreeHour };
}

export async function getRoomsRibbon(dateIst: string): Promise<{
  dateIst: string;
  rooms: RoomRibbonData[];
  faculty: FacultySummary[];
  serverTime: string;
}> {
  await ensureDailyDemoReset();
  await runLazySweep().catch(() => {});

  const { dayStartIso, dayEndIso } = getDayBoundsIso(dateIst);
  const [roomsRes, allocRes, faculty] = await Promise.all([
    query<RoomRow>(
      `SELECT id, slug, name, location_label, capacity, has_projector, buffer_minutes, is_operational, status_note
       FROM resources ORDER BY name ASC`
    ),
    query<{
      id: string;
      booking_id: string;
      resource_id: string;
      room_name: string;
      starts_at: string;
      ends_at: string;
      effective_until: string;
      status: BookingStatus;
      purpose: string;
      user_id: string;
      user_name: string;
      roll_no: string | null;
      department: string;
      faculty_id: string | null;
      faculty_name: string | null;
      hold_expires_at: string | null;
    }>(
      `SELECT a.id, a.booking_id, a.resource_id, r.name AS room_name,
              a.starts_at, a.ends_at, a.effective_until, a.status,
              b.purpose, b.user_id, u.full_name AS user_name, b.roll_no, b.department,
              b.faculty_id, f.full_name AS faculty_name, b.hold_expires_at
       FROM booking_allocations a
       JOIN bookings b ON b.id = a.booking_id
       JOIN resources r ON r.id = a.resource_id
       JOIN users u ON u.id = b.user_id
       LEFT JOIN users f ON f.id = b.faculty_id
       WHERE a.status IN ('held', 'confirmed', 'key_out', 'maintenance')
         AND a.period && tstzrange($1::timestamptz, $2::timestamptz, '[)')
       ORDER BY a.starts_at ASC`,
      [dayStartIso, dayEndIso]
    ),
    listFaculty(),
  ]);

  const byRoom = new Map<string, RoomAllocationView[]>();
  for (const row of allocRes.rows) {
    const endsAt = new Date(row.ends_at).toISOString();
    const view: RoomAllocationView = {
      id: row.id,
      bookingId: row.booking_id,
      roomId: row.resource_id,
      roomName: row.room_name,
      startsAt: new Date(row.starts_at).toISOString(),
      endsAt,
      effectiveUntil: new Date(row.effective_until).toISOString(),
      status: row.status,
      purpose: row.purpose,
      userId: row.user_id,
      userName: row.user_name,
      rollNo: row.roll_no,
      department: row.department,
      facultyId: row.faculty_id,
      facultyName: row.faculty_name,
      holdExpiresAt: row.hold_expires_at ? new Date(row.hold_expires_at).toISOString() : null,
      isOverdue: isKeyOverdue(row.status, endsAt),
    };
    const arr = byRoom.get(row.resource_id) ?? [];
    arr.push(view);
    byRoom.set(row.resource_id, arr);
  }

  const rooms: RoomRibbonData[] = roomsRes.rows.map((r) => {
    const room = mapRoom(r);
    const allocations = byRoom.get(room.id) ?? [];
    const { freeRanges, nextFreeHour } = room.isOperational
      ? computeFreeRanges(dateIst, allocations)
      : { freeRanges: [], nextFreeHour: null };
    return { room, allocations, freeRanges, nextFreeHour };
  });

  return { dateIst, rooms, faculty, serverTime: new Date().toISOString() };
}

async function loadOverdueRoomsMap(): Promise<Map<string, { endsAt: string; userName: string }>> {
  const res = await query<{ room_id: string; ends_at: string; user_name: string }>(
    `SELECT a.resource_id AS room_id, b.ends_at, u.full_name AS user_name
     FROM bookings b
     JOIN booking_allocations a ON a.booking_id = b.id
     JOIN users u ON u.id = b.user_id
     WHERE b.status = 'key_out' AND b.ends_at + interval '15 minutes' < now()`
  );
  const map = new Map<string, { endsAt: string; userName: string }>();
  for (const r of res.rows) {
    map.set(r.room_id, { endsAt: new Date(r.ends_at).toISOString(), userName: r.user_name });
  }
  return map;
}

export async function getBookingById(bookingId: string, client?: PoolClient): Promise<BookingView | null> {
  const exec = client ? client.query.bind(client) : query;
  const res = await exec<BookingRow>(`${BOOKING_SELECT} WHERE b.id = $1`, [bookingId]);
  if (!res.rows[0]) return null;
  const overdueRooms = client ? undefined : await loadOverdueRoomsMap();
  return mapBooking(res.rows[0], overdueRooms);
}

export async function listBookings(filters: {
  userId?: string;
  facultyId?: string;
  deskOnly?: boolean;
  status?: BookingStatus;
  includeAll?: boolean;
  dateIst?: string;
  limit?: number;
}): Promise<BookingView[]> {
  await ensureDailyDemoReset();
  await runLazySweep().catch(() => {});

  const where: string[] = [];
  const params: unknown[] = [];

  if (filters.userId) {
    params.push(filters.userId);
    where.push(`b.user_id = $${params.length}`);
  }
  if (filters.facultyId) {
    params.push(filters.facultyId);
    where.push(`b.faculty_id = $${params.length}`);
  }
  if (filters.deskOnly) {
    where.push(`b.status IN ('confirmed', 'key_out', 'returned')`);
  }
  if (filters.status) {
    params.push(filters.status);
    where.push(`b.status = $${params.length}`);
  } else if (!filters.includeAll && !filters.deskOnly && !filters.userId && !filters.facultyId) {
    where.push(`b.status IN ('held', 'confirmed', 'key_out', 'maintenance')`);
  }
  if (filters.dateIst) {
    const { dayStartIso, dayEndIso } = getDayBoundsIso(filters.dateIst);
    params.push(dayStartIso, dayEndIso);
    where.push(
      `tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange($${params.length - 1}::timestamptz, $${params.length}::timestamptz, '[)')`
    );
  }

  params.push(filters.limit ?? 80);
  const [res, overdueRooms] = await Promise.all([
    query<BookingRow>(
      `${BOOKING_SELECT}
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
       ORDER BY
         CASE b.status WHEN 'key_out' THEN 0 WHEN 'confirmed' THEN 1 WHEN 'held' THEN 2 ELSE 3 END,
         b.starts_at ASC
       LIMIT $${params.length}`,
      params
    ),
    loadOverdueRoomsMap(),
  ]);

  return res.rows.map((r) => mapBooking(r, overdueRooms));
}

async function computeConflictAlternatives(
  room: RoomRow,
  startsAtIso: string,
  endsAtIso: string
): Promise<ConflictAlternative[]> {
  const dateIst = todayIstDate(new Date(startsAtIso));
  const durMs = new Date(endsAtIso).getTime() - new Date(startsAtIso).getTime();
  const ribbon = await getRoomsRibbon(dateIst);
  const alts: ConflictAlternative[] = [];

  // 1. Same room next free slot of same duration
  const thisRoom = ribbon.rooms.find((x) => x.room.id === room.id);
  if (thisRoom) {
    const targetMs = new Date(startsAtIso).getTime();
    for (const fr of thisRoom.freeRanges) {
      const fs = new Date(fr.startsAt).getTime();
      const fe = new Date(fr.endsAt).getTime();
      const s = Math.max(fs, targetMs);
      if (s + durMs <= fe && s !== targetMs) {
        const sIso = new Date(s).toISOString();
        const eIso = new Date(s + durMs).toISOString();
        alts.push({
          type: "same_room",
          roomId: room.id,
          roomName: room.name,
          startsAt: sIso,
          endsAt: eIso,
          label: `${formatIstRange12(sIso, eIso)}`,
        });
        break;
      }
    }
  }

  // 2. Another free room at the exact same window
  const sMs = new Date(startsAtIso).getTime();
  const eMs = new Date(endsAtIso).getTime();
  for (const other of ribbon.rooms) {
    if (other.room.id === room.id || !other.room.isOperational) continue;
    const isBusy = other.allocations.some(
      (a) => sMs < new Date(a.effectiveUntil).getTime() && eMs > new Date(a.startsAt).getTime()
    );
    if (!isBusy) {
      alts.push({
        type: "other_room",
        roomId: other.room.id,
        roomName: other.room.name,
        startsAt: startsAtIso,
        endsAt: endsAtIso,
        label: `${other.room.name} at ${formatIstTime12(startsAtIso)}`,
      });
      if (alts.length >= 2) break;
    }
  }

  return alts;
}

export async function getStudentStanding(userId: string): Promise<StudentStanding> {
  await runLazySweep().catch(() => {});

  const [openRes, strikesRes] = await Promise.all([
    query<{ count: number }>(
      `SELECT count(*)::int AS count FROM bookings WHERE user_id = $1 AND status = 'held'`,
      [userId]
    ),
    query<{
      id: string;
      user_id: string;
      user_name: string;
      roll_no: string | null;
      booking_id: string | null;
      reason: string;
      created_at: string;
      cleared_at: string | null;
      cleared_by_name: string | null;
      clear_reason: string | null;
    }>(
      `SELECT s.id, s.user_id, u.full_name AS user_name, u.roll_no, s.booking_id, s.reason,
              s.created_at, s.cleared_at, cb.full_name AS cleared_by_name, s.clear_reason
       FROM strikes s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN users cb ON cb.id = s.cleared_by
       WHERE s.user_id = $1
       ORDER BY s.created_at DESC`,
      [userId]
    ),
  ]);

  const nowMs = Date.now();
  const windowStart = nowMs - 30 * 24 * 60 * 60_000;
  const evalResult = evaluateStrikes(
    strikesRes.rows.map((s) => ({
      createdAt: new Date(s.created_at).toISOString(),
      clearedAt: s.cleared_at ? new Date(s.cleared_at).toISOString() : null,
    })),
    nowMs
  );

  return {
    openRequestCount: openRes.rows[0]?.count ?? 0,
    maxOpenRequests: MAX_OPEN_REQUESTS,
    activeStrikeCount: evalResult.activeCount,
    strikeLimit: STRIKE_LIMIT,
    suspendedUntil: evalResult.suspendedUntil,
    strikes: strikesRes.rows.map((s) => ({
      id: s.id,
      userId: s.user_id,
      userName: s.user_name,
      rollNo: s.roll_no,
      bookingId: s.booking_id,
      reason: s.reason,
      createdAt: new Date(s.created_at).toISOString(),
      clearedAt: s.cleared_at ? new Date(s.cleared_at).toISOString() : null,
      clearedByName: s.cleared_by_name,
      clearReason: s.clear_reason,
      isActiveWindow: !s.cleared_at && new Date(s.created_at).getTime() >= windowStart,
    })),
  };
}

export async function listAllStrikes(): Promise<StrikeRecord[]> {
  const res = await query<{
    id: string;
    user_id: string;
    user_name: string;
    roll_no: string | null;
    booking_id: string | null;
    reason: string;
    created_at: string;
    cleared_at: string | null;
    cleared_by_name: string | null;
    clear_reason: string | null;
  }>(
    `SELECT s.id, s.user_id, u.full_name AS user_name, u.roll_no, s.booking_id, s.reason,
            s.created_at, s.cleared_at, cb.full_name AS cleared_by_name, s.clear_reason
     FROM strikes s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN users cb ON cb.id = s.cleared_by
     ORDER BY s.cleared_at IS NOT NULL ASC, s.created_at DESC`
  );
  const windowStart = Date.now() - 30 * 24 * 60 * 60_000;
  return res.rows.map((s) => ({
    id: s.id,
    userId: s.user_id,
    userName: s.user_name,
    rollNo: s.roll_no,
    bookingId: s.booking_id,
    reason: s.reason,
    createdAt: new Date(s.created_at).toISOString(),
    clearedAt: s.cleared_at ? new Date(s.cleared_at).toISOString() : null,
    clearedByName: s.cleared_by_name,
    clearReason: s.clear_reason,
    isActiveWindow: !s.cleared_at && new Date(s.created_at).getTime() >= windowStart,
  }));
}

export interface CreateRoomRequestInput {
  roomId: string;
  startsAt: string;
  endsAt: string;
  purpose: string;
  facultyId: string;
  rollNo: string;
  department: string;
  avNeeded: boolean;
  idempotencyKey?: string;
}

async function resolveIdempotentBooking(
  idempotencyKey: string,
  actor: SessionUser,
  input: CreateRoomRequestInput,
  client?: PoolClient
): Promise<{ booking: BookingView; idempotentReplay: true } | null> {
  const exec = client ? client.query.bind(client) : query;
  const res = await exec<{
    id: string;
    user_id: string;
    resource_id: string;
    starts_at: string;
    ends_at: string;
  }>(
    `SELECT b.id, b.user_id, a.resource_id, b.starts_at, b.ends_at
     FROM bookings b
     JOIN booking_allocations a ON a.booking_id = b.id
     WHERE b.idempotency_key = $1
     LIMIT 1`,
    [idempotencyKey]
  );
  const row = res.rows[0];
  if (!row) return null;

  if (row.user_id !== actor.id) {
    throw new SlotLockError(409, {
      error: "This idempotency key is already used by another account.",
      code: "IDEMPOTENCY_KEY_REUSED",
    });
  }
  const sameRoom = row.resource_id === input.roomId;
  const sameStart = new Date(row.starts_at).getTime() === new Date(input.startsAt).getTime();
  const sameEnd = new Date(row.ends_at).getTime() === new Date(input.endsAt).getTime();
  if (!sameRoom || !sameStart || !sameEnd) {
    throw new SlotLockError(409, {
      error: "This idempotency key was already used for a different room or time.",
      code: "IDEMPOTENCY_KEY_REUSED",
    });
  }

  const booking = await getBookingById(row.id, client);
  if (!booking) return null;
  return { booking, idempotentReplay: true };
}

export async function createRoomRequest(
  actor: SessionUser,
  input: CreateRoomRequestInput
): Promise<{ booking: BookingView; idempotentReplay: boolean }> {
  // Fast pre-transaction idempotency check
  if (input.idempotencyKey) {
    const replay = await resolveIdempotentBooking(input.idempotencyKey, actor, input);
    if (replay) return replay;
  }

  // Allow short-notice requests (hold expiry clamps to min(start, max(now+30m, min(now+24h, start-2h))))
  const startMs = new Date(input.startsAt).getTime();
  if (startMs <= Date.now()) {
    throw new SlotLockError(400, {
      error: "Choose a start time in the future.",
    });
  }

  let targetRoom: RoomRow | undefined;

  const runAttempt = () =>
    withTransaction(async (client) => {
      // 1. Lock the requesting user's row FIRST (serializes quota check & concurrent idempotency replays)
      await client.query(`SELECT id FROM users WHERE id = $1 FOR UPDATE`, [actor.id]);

      // 2. Acquire advisory transaction lock on roomId
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [input.roomId]);

      // 2b. Re-check idempotency key INSIDE the locked transaction (before quota check and INSERT)
      if (input.idempotencyKey) {
        const replay = await resolveIdempotentBooking(input.idempotencyKey, actor, input, client);
        if (replay) return replay;
      }

      // 3. Lazy sweep stale holds and no-show keys inside the transaction
      await runLazyExpiryInTx(client);

      // 4. Verify room exists and is operational
      const roomRes = await client.query<RoomRow>(
        `SELECT id, slug, name, location_label, capacity, has_projector, buffer_minutes, is_operational, status_note
         FROM resources WHERE id = $1`,
        [input.roomId]
      );
      targetRoom = roomRes.rows[0];
      if (!targetRoom) {
        throw new SlotLockError(404, { error: "Selected room does not exist." });
      }
      if (!targetRoom.is_operational) {
        throw new SlotLockError(409, {
          error: `${targetRoom.name} is temporarily offline.`,
          code: "ROOM_OFFLINE",
        });
      }

      // 5. Verify faculty exists
      const facRes = await client.query<{ id: string; full_name: string }>(
        `SELECT id, full_name FROM users WHERE id = $1 AND role = 'faculty'`,
        [input.facultyId]
      );
      if (!facRes.rows[0]) {
        throw new SlotLockError(400, { error: "Select a valid faculty in charge." });
      }

      // 6. Guardrail: 3 strikes in 30 days -> 7-day suspension
      const strikesRes = await client.query<{ created_at: string; cleared_at: string | null }>(
        `SELECT created_at, cleared_at FROM strikes WHERE user_id = $1`,
        [actor.id]
      );
      const standing = evaluateStrikes(
        strikesRes.rows.map((s) => ({
          createdAt: new Date(s.created_at).toISOString(),
          clearedAt: s.cleared_at ? new Date(s.cleared_at).toISOString() : null,
        }))
      );
      if (standing.isSuspended && standing.suspendedUntil) {
        throw new SlotLockError(403, {
          error: `Booking paused until ${formatIstDateLabelShort(standing.suspendedUntil)} after 3 strikes in 30 days. Contact Room Office to appeal.`,
          code: "STRIKE_SUSPENDED",
        });
      }

      // 7. Guardrail: max 2 open (held) requests per student (checked under user row FOR UPDATE lock!)
      const openRes = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM bookings WHERE user_id = $1 AND status = 'held'`,
        [actor.id]
      );
      if ((openRes.rows[0]?.count ?? 0) >= MAX_OPEN_REQUESTS) {
        throw new SlotLockError(409, {
          error: `You already have ${MAX_OPEN_REQUESTS} open requests waiting for approval. Cancel one or wait for faculty response.`,
          code: "QUOTA_EXCEEDED",
        });
      }

      const cost = estimateBookingCost(input.startsAt, input.endsAt, input.avNeeded);
      const holdExpiresAt = getApprovalExpiryIso(input.startsAt);

      const bookingRes = await client.query<{ id: string }>(
        `INSERT INTO bookings (
           user_id, faculty_id, roll_no, department, starts_at, ends_at,
           av_needed, cost_estimate_inr, cost_breakdown, status, hold_expires_at,
           purpose, idempotency_key
         ) VALUES ($1,$2,$3,$4,$5::timestamptz,$6::timestamptz,$7,$8,$9::jsonb,'held',$10::timestamptz,$11,$12)
         RETURNING id`,
        [
          actor.id,
          input.facultyId,
          input.rollNo,
          input.department,
          input.startsAt,
          input.endsAt,
          input.avNeeded,
          cost.totalInr,
          JSON.stringify(cost),
          holdExpiresAt,
          input.purpose,
          input.idempotencyKey ?? null,
        ]
      );
      const bookingId = bookingRes.rows[0].id;

      await client.query(
        `INSERT INTO booking_allocations (booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
         VALUES ($1,$2,$3::timestamptz,$4::timestamptz,$5,'held')`,
        [bookingId, targetRoom.id, input.startsAt, input.endsAt, targetRoom.buffer_minutes]
      );

      await writeAudit(
        actor.fullName,
        actor.role,
        actor.id,
        "booking.requested",
        `Requested ${targetRoom.name} for ${formatIstRange12(input.startsAt, input.endsAt)} — awaiting ${facRes.rows[0].full_name}.`,
        {
          resourceId: targetRoom.id,
          bookingId,
          metadata: { avNeeded: input.avNeeded, costEstimateInr: cost.totalInr, holdExpiresAt },
          client,
        }
      );

      const appBaseUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3005").replace(/\/$/, "");
      const signedToken = createApprovalToken(bookingId, input.facultyId, holdExpiresAt);
      const signedApprovalUrl = `${appBaseUrl}/approve/${encodeURIComponent(signedToken)}`;

      await insertNoticeInTx(client, {
        recipientId: input.facultyId,
        bookingId,
        kind: "request_made",
        text: `${formatNoticeText("request_made", {
          roomName: targetRoom.name,
          when: formatIstRange12(input.startsAt, input.endsAt),
          purpose: input.purpose,
          studentName: actor.fullName,
        })} Quick link: ${signedApprovalUrl}`,
      });

      const booking = await getBookingById(bookingId, client);
      if (!booking) throw new Error("Failed to load created request.");
      return { booking, idempotentReplay: false };
    });

  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await runAttempt();
      } catch (err) {
        if (getPgErrorCode(err) === "40P01") {
          if (attempt === 0) continue;
          await writeAudit(actor.fullName, actor.role, actor.id, "booking.deadlock_40p01", "Deadlock 40P01 retried once; returned 409.", {
            resourceId: input.roomId,
            sqlstate: "40P01",
          }).catch(() => {});
          throw new SlotLockError(409, {
            error: "Concurrent contention (40P01). Please tap Request room again.",
            code: "OVERLAP_CONFLICT",
            sqlstate: "40P01",
          });
        }
        throw err;
      }
    }
    throw new Error("Unreachable retry loop exit");
  } catch (err) {
    if (err instanceof SlotLockError) throw err;

    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const replay = await resolveIdempotentBooking(input.idempotencyKey, actor, input);
      if (replay) return replay;
    }

    if (isPgExclusionViolation(err)) {
      const alternatives = targetRoom
        ? await computeConflictAlternatives(targetRoom, input.startsAt, input.endsAt).catch(() => [])
        : [];
      const altText =
        alternatives.length > 0
          ? ` Free: ${alternatives.map((a) => a.label).join(", or ")}.`
          : " Try another time or room.";

      await writeAudit(
        actor.fullName,
        actor.role,
        actor.id,
        "booking.conflict_23p01",
        `Blocked overlapping request on ${targetRoom?.name ?? "room"} (${formatIstRange12(input.startsAt, input.endsAt)}) via EXCLUDE USING gist.`,
        { resourceId: targetRoom?.id ?? null, sqlstate: "23P01", metadata: { pgDetail: getPgErrorDetail(err) } }
      ).catch(() => {});

      throw new SlotLockError(409, {
        error: `${targetRoom?.name ?? "This room"} was just taken for ${formatIstRange12(input.startsAt, input.endsAt)}.${altText}`,
        code: "OVERLAP_CONFLICT",
        sqlstate: "23P01",
        alternatives,
      });
    }

    throw err;
  }
}

function formatIstDateLabelShort(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export async function decideFacultyRequest(
  actor: SessionUser,
  bookingId: string,
  decision: "approve" | "reject",
  reason?: string,
  opts?: { viaSignedLink?: boolean }
): Promise<BookingView> {
  if (actor.role !== "faculty" && actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only faculty in charge or admin can decide requests." });
  }

  return withTransaction(async (client) => {
    await runLazyExpiryInTx(client);

    const rowRes = await client.query<{
      faculty_id: string | null;
      user_id: string;
      starts_at: string;
      ends_at: string;
      purpose: string;
      room_name: string;
      status: BookingStatus;
    }>(
      `SELECT b.faculty_id, b.user_id, b.starts_at, b.ends_at, b.purpose, r.name AS room_name, b.status
       FROM bookings b
       JOIN booking_allocations a ON a.booking_id = b.id
       JOIN resources r ON r.id = a.resource_id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    const row = rowRes.rows[0];
    if (!row) throw new SlotLockError(404, { error: "Request not found." });

    if (actor.role === "faculty" && row.faculty_id !== actor.id) {
      throw new SlotLockError(403, { error: "This request does not name you as faculty in charge." });
    }

    const when = formatIstRange12(new Date(row.starts_at).toISOString(), new Date(row.ends_at).toISOString());

    if (decision === "approve") {
      const code = generateKeyCode();
      const { validFrom, validUntil } = getKeyValidityWindow(new Date(row.starts_at).toISOString());
      await executeTransitionInTx(client, {
        bookingId,
        to: "confirmed",
        actor: actor.role,
        actorUser: actor,
        reason: reason || "Approved",
        extraSetSql: `decision_reason = $4, decided_at = now(), decided_by = $5, hold_expires_at = NULL,
                      key_code = $6, key_valid_from = $7::timestamptz, key_valid_until = $8::timestamptz,
                      key_failed_attempts = 0, key_locked = false`,
        extraParams: [reason || "Approved", actor.id, code, validFrom, validUntil],
        auditAction: opts?.viaSignedLink ? "approval.approved_signed_link" : "approval.approved",
        auditDetail: opts?.viaSignedLink
          ? `Approved via signed link and issued 6-digit key code (valid ${formatIstTime12(validFrom)}–${formatIstTime12(validUntil)}).`
          : `Approved request and issued 6-digit key code (valid ${formatIstTime12(validFrom)}–${formatIstTime12(validUntil)}).`,
      });
      await insertNoticeInTx(client, {
        recipientId: row.user_id,
        bookingId,
        kind: "approved",
        text: formatNoticeText("approved", { roomName: row.room_name, when, purpose: row.purpose }),
      });
    } else {
      const finalReason = reason?.trim() || "Not approved";
      await executeTransitionInTx(client, {
        bookingId,
        to: "rejected",
        actor: actor.role,
        actorUser: actor,
        reason: finalReason,
        extraSetSql: `decision_reason = $4, decided_at = now(), decided_by = $5, hold_expires_at = NULL`,
        extraParams: [finalReason, actor.id],
        auditAction: opts?.viaSignedLink ? "approval.rejected_signed_link" : "approval.rejected",
        auditDetail: opts?.viaSignedLink ? `Rejected via signed link: ${finalReason}` : undefined,
      });
      await insertNoticeInTx(client, {
        recipientId: row.user_id,
        bookingId,
        kind: "rejected",
        text: formatNoticeText("rejected", {
          roomName: row.room_name,
          when,
          purpose: row.purpose,
          reason: finalReason,
        }),
      });
    }

    const updated = await getBookingById(bookingId, client);
    if (!updated) throw new Error("Failed to reload booking.");
    return updated;
  });
}

export async function recordNudge(actor: SessionUser, bookingId: string): Promise<BookingView> {
  return withTransaction(async (client) => {
    const cur = await client.query<{
      user_id: string;
      faculty_id: string | null;
      status: BookingStatus;
      purpose: string;
      starts_at: string;
      ends_at: string;
      hold_expires_at: string | null;
      last_nudged_at: string | null;
      room_name: string;
      student_name: string;
    }>(
      `SELECT b.user_id, b.faculty_id, b.status, b.purpose, b.starts_at, b.ends_at,
              b.hold_expires_at, b.last_nudged_at, r.name AS room_name, u.full_name AS student_name
       FROM bookings b
       JOIN booking_allocations a ON a.booking_id = b.id
       JOIN resources r ON r.id = a.resource_id
       JOIN users u ON u.id = b.user_id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    const row = cur.rows[0];
    if (!row) throw new SlotLockError(404, { error: "Request not found." });
    if (row.user_id !== actor.id && actor.role !== "admin") {
      throw new SlotLockError(403, { error: "You can only nudge your own request." });
    }
    if (row.status !== "held") {
      throw new SlotLockError(409, { error: "Only pending requests can be nudged." });
    }
    if (row.last_nudged_at) {
      const elapsedMs = Date.now() - new Date(row.last_nudged_at).getTime();
      const cooldownMs = 2 * 60_000;
      if (elapsedMs < cooldownMs) {
        const waitSec = Math.ceil((cooldownMs - elapsedMs) / 1000);
        throw new SlotLockError(429, {
          error: `Reminder already sent. Try again in ${waitSec}s.`,
        });
      }
    }

    await client.query(
      `UPDATE bookings SET nudge_count = nudge_count + 1, last_nudged_at = now(), updated_at = now() WHERE id = $1`,
      [bookingId]
    );

    if (row.faculty_id) {
      const appBaseUrl = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3005").replace(/\/$/, "");
      const signedToken = createApprovalToken(
        bookingId,
        row.faculty_id,
        row.hold_expires_at ? new Date(row.hold_expires_at).toISOString() : null
      );
      const signedUrl = `${appBaseUrl}/approve/${encodeURIComponent(signedToken)}`;
      const when = formatIstRange12(new Date(row.starts_at).toISOString(), new Date(row.ends_at).toISOString());
      await insertNoticeInTx(client, {
        recipientId: row.faculty_id,
        bookingId,
        kind: "request_made",
        text: `Reminder: ${formatNoticeText("request_made", {
          roomName: row.room_name,
          when,
          purpose: row.purpose,
          studentName: row.student_name,
        })} Quick link: ${signedUrl}`,
      });
    }

    await writeAudit(actor.fullName, actor.role, actor.id, "approval.nudged", "Re-queued reminder notice for faculty in charge.", {
      bookingId,
      client,
    });
    const updated = await getBookingById(bookingId, client);
    if (!updated) throw new Error("Failed to reload booking.");
    return updated;
  });
}

export async function cancelBooking(actor: SessionUser, bookingId: string, reason?: string): Promise<BookingView> {
  return withTransaction(async (client) => {
    const cur = await client.query<{ user_id: string }>(`SELECT user_id FROM bookings WHERE id = $1`, [bookingId]);
    if (!cur.rows[0]) throw new SlotLockError(404, { error: "Booking not found." });
    if (actor.role !== "admin" && cur.rows[0].user_id !== actor.id) {
      throw new SlotLockError(403, { error: "You can only cancel your own booking." });
    }

    await executeTransitionInTx(client, {
      bookingId,
      to: "cancelled",
      actor: actor.role,
      actorUser: actor,
      reason: reason || "Cancelled",
      extraSetSql: `decision_reason = $4, hold_expires_at = NULL`,
      extraParams: [reason || "Cancelled"],
      auditAction: "booking.cancelled",
    });

    const updated = await getBookingById(bookingId, client);
    if (!updated) throw new Error("Failed to reload booking.");
    return updated;
  });
}

export async function giveKeyWithCode(
  actor: SessionUser,
  bookingId: string,
  enteredCode: string
): Promise<BookingView> {
  if (actor.role !== "security" && actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only Security Desk or Admin can hand over keys." });
  }

  return withTransaction(async (client) => {
    await runLazyExpiryInTx(client);

    const res = await client.query<{
      id: string;
      status: BookingStatus;
      key_code: string | null;
      key_valid_from: string | null;
      key_valid_until: string | null;
      key_failed_attempts: number;
      key_locked: boolean;
      purpose: string;
      room_name: string;
      resource_id: string;
    }>(
      `SELECT b.id, b.status, b.key_code, b.key_valid_from, b.key_valid_until,
              b.key_failed_attempts, b.key_locked, b.purpose, r.name AS room_name, a.resource_id
       FROM bookings b
       JOIN booking_allocations a ON a.booking_id = b.id
       JOIN resources r ON r.id = a.resource_id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    const row = res.rows[0];
    if (!row) throw new SlotLockError(404, { error: "Booking not found." });

    if (row.status === "no_show") {
      throw new SlotLockError(409, {
        error: `Too late: pickup window closed for ${row.room_name}. Marked no-show and slot freed.`,
        code: "KEY_WINDOW_CLOSED",
      });
    }
    if (row.status !== "confirmed") {
      throw new SlotLockError(409, {
        error: `Cannot give key while booking is "${row.status}".`,
        code: "INVALID_TRANSITION",
      });
    }
    if (row.key_locked) {
      throw new SlotLockError(409, {
        error: `Key code locked after ${MAX_WRONG_KEY_ATTEMPTS} wrong attempts. Ask Admin to reissue.`,
        code: "KEY_CODE_LOCKED",
        failedAttempts: row.key_failed_attempts,
        remainingAttempts: 0,
      });
    }
    if (row.key_valid_from && row.key_valid_until) {
      const win = evaluateKeyWindow(
        new Date(row.key_valid_from).toISOString(),
        new Date(row.key_valid_until).toISOString()
      );
      if (win === "too_early") {
        const validFromIso = new Date(row.key_valid_from).toISOString();
        const openDate = todayIstDate(new Date(validFromIso));
        const openTime = formatIstTime12(validFromIso);
        const isToday = openDate === todayIstDate();
        const whenLabel = isToday ? `at ${openTime}` : `${formatIstDateLabelShort(validFromIso)} at ${openTime}`;
        throw new SlotLockError(409, {
          error: `Too early. Key pickup opens ${whenLabel}.`,
          code: "KEY_WINDOW_CLOSED",
        });
      }
      if (win === "expired") {
        throw new SlotLockError(409, {
          error: `Pickup window closed at ${formatIstTime12(new Date(row.key_valid_until).toISOString())}.`,
          code: "KEY_WINDOW_CLOSED",
        });
      }
    }

    const expectedBuf = Buffer.from(row.key_code ?? "000000");
    const gotBuf = Buffer.from(enteredCode);
    const match = expectedBuf.length === gotBuf.length && crypto.timingSafeEqual(expectedBuf, gotBuf);

    if (!match) {
      const attempts = row.key_failed_attempts + 1;
      const locked = attempts >= MAX_WRONG_KEY_ATTEMPTS;
      await client.query(
        `UPDATE bookings SET key_failed_attempts = $2, key_locked = $3, updated_at = now() WHERE id = $1`,
        [bookingId, attempts, locked]
      );
      await writeAudit(
        actor.fullName,
        actor.role,
        actor.id,
        locked ? "key.code_locked" : "key.code_mismatch",
        locked
          ? `Wrong code attempt ${attempts}/${MAX_WRONG_KEY_ATTEMPTS} for ${row.room_name} — key code locked.`
          : `Wrong code attempt ${attempts}/${MAX_WRONG_KEY_ATTEMPTS} for ${row.room_name}.`,
        { resourceId: row.resource_id, bookingId, client }
      );
      // Commit failure counter! (Throw only via returning? No, we return an error payload AFTER commit below!)
      return {
        locked,
        attempts,
        remaining: Math.max(0, MAX_WRONG_KEY_ATTEMPTS - attempts),
      } as const;
    }

    await executeTransitionInTx(client, {
      bookingId,
      to: "key_out",
      actor: actor.role,
      actorUser: actor,
      extraSetSql: `key_issued_at = now(), key_issued_by = $4, key_failed_attempts = 0`,
      extraParams: [actor.id],
      auditAction: "key.given",
      auditDetail: `Key given for ${row.room_name} ("${row.purpose}") after code verification.`,
    });

    const updated = await getBookingById(bookingId, client);
    if (!updated) throw new Error("Failed to reload booking.");
    return updated;
  }).then((result) => {
    // Re-throw wrong code as HTTP 409 AFTER transaction committed the incremented attempt counter!
    if ("locked" in result && !("roomName" in result)) {
      throw new SlotLockError(409, {
        error: result.locked
          ? `Code locked after ${MAX_WRONG_KEY_ATTEMPTS} wrong tries. Ask Admin to reissue.`
          : `Wrong code. ${result.remaining} attempt${result.remaining === 1 ? "" : "s"} left.`,
        code: result.locked ? "KEY_CODE_LOCKED" : "KEY_CODE_INVALID",
        failedAttempts: result.attempts,
        remainingAttempts: result.remaining,
      });
    }
    return result as BookingView;
  });
}

export async function returnKey(
  actor: SessionUser,
  bookingId: string,
  condition: RoomCondition,
  note?: string
): Promise<{ booking: BookingView; strikeIssued: boolean }> {
  if (actor.role !== "security" && actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only Security Desk or Admin can record key returns." });
  }

  return withTransaction(async (client) => {
    const move = await executeTransitionInTx(client, {
      bookingId,
      to: "returned",
      actor: actor.role,
      actorUser: actor,
      reason: note || condition,
      extraSetSql: `key_returned_at = now(), key_returned_by = $4, room_condition = $5, condition_note = $6`,
      extraParams: [actor.id, condition, note?.trim() || null],
      auditAction: "key.returned",
      auditDetail: `Key returned — condition: ${condition.replace("_", " ")}${note?.trim() ? ` (${note.trim()})` : ""}.`,
    });

    let strikeIssued = false;
    if (condition === "not_cleaned" || condition === "damaged") {
      strikeIssued = true;
      const condLabel = condition === "not_cleaned" ? "Room left not cleaned" : "Room reported damaged";
      const strikeReason = `${condLabel}${note?.trim() ? `: ${note.trim()}` : ""}`;
      await client.query(
        `INSERT INTO strikes (user_id, booking_id, reason) VALUES ($1, $2, $3)`,
        [move.userId, bookingId, strikeReason]
      );
      await writeAudit(
        actor.fullName,
        actor.role,
        actor.id,
        "strike.issued",
        `Strike issued on return: ${condLabel}${note?.trim() ? ` (${note.trim()})` : ""}.`,
        { resourceId: move.roomId, bookingId, client }
      );
      const bMeta = await client.query<{ starts_at: string; ends_at: string; room_name: string }>(
        `SELECT b.starts_at, b.ends_at, r.name AS room_name
         FROM bookings b
         JOIN booking_allocations a ON a.booking_id = b.id
         JOIN resources r ON r.id = a.resource_id
         WHERE b.id = $1`,
        [bookingId]
      );
      const meta = bMeta.rows[0];
      const when = meta
        ? formatIstRange12(new Date(meta.starts_at).toISOString(), new Date(meta.ends_at).toISOString())
        : "recent booking";
      await insertNoticeInTx(client, {
        recipientId: move.userId,
        bookingId,
        kind: "strike_added",
        text: formatNoticeText("strike_added", {
          roomName: meta?.room_name ?? "room",
          when,
          purpose: move.purpose,
          reason: strikeReason,
        }),
      });
    }

    const booking = await getBookingById(bookingId, client);
    if (!booking) throw new Error("Failed to reload booking.");
    return { booking, strikeIssued };
  });
}

export async function reissueKeyCode(actor: SessionUser, bookingId: string): Promise<BookingView> {
  if (actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only Admin can reissue a locked key code." });
  }

  return withTransaction(async (client) => {
    const cur = await client.query<{ status: BookingStatus; starts_at: string; resource_id: string }>(
      `SELECT b.status, b.starts_at, a.resource_id
       FROM bookings b JOIN booking_allocations a ON a.booking_id = b.id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    if (!cur.rows[0]) throw new SlotLockError(404, { error: "Booking not found." });
    if (cur.rows[0].status !== "confirmed") {
      throw new SlotLockError(409, { error: "Can only reissue a key code for an approved booking." });
    }

    const newCode = generateKeyCode();
    await client.query(
      `UPDATE bookings
       SET key_code = $2, key_failed_attempts = 0, key_locked = false, updated_at = now()
       WHERE id = $1`,
      [bookingId, newCode]
    );
    await writeAudit(actor.fullName, actor.role, actor.id, "key.reissued", "Admin reissued 6-digit key code and cleared lockout.", {
      resourceId: cur.rows[0].resource_id,
      bookingId,
      client,
    });

    const updated = await getBookingById(bookingId, client);
    if (!updated) throw new Error("Failed to reload booking.");
    return updated;
  });
}

export async function clearStrike(actor: SessionUser, strikeId: string, reason: string): Promise<StrikeRecord> {
  if (actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only Admin can clear strikes." });
  }

  return withTransaction(async (client) => {
    const res = await client.query<{ id: string; user_id: string; booking_id: string | null; reason: string }>(
      `UPDATE strikes
       SET cleared_at = now(), cleared_by = $2, clear_reason = $3
       WHERE id = $1 AND cleared_at IS NULL
       RETURNING id, user_id, booking_id, reason`,
      [strikeId, actor.id, reason.trim()]
    );
    if (!res.rows[0]) {
      throw new SlotLockError(404, { error: "Active strike not found (may already be cleared)." });
    }

    await writeAudit(
      actor.fullName,
      actor.role,
      actor.id,
      "strike.cleared",
      `Cleared strike "${res.rows[0].reason}" — reason: ${reason.trim()}`,
      { bookingId: res.rows[0].booking_id, client }
    );

    const joined = await client.query<{
      id: string;
      user_id: string;
      user_name: string;
      roll_no: string | null;
      booking_id: string | null;
      reason: string;
      created_at: string;
      cleared_at: string | null;
      cleared_by_name: string | null;
      clear_reason: string | null;
    }>(
      `SELECT s.id, s.user_id, u.full_name AS user_name, u.roll_no, s.booking_id, s.reason,
              s.created_at, s.cleared_at, cb.full_name AS cleared_by_name, s.clear_reason
       FROM strikes s JOIN users u ON u.id = s.user_id LEFT JOIN users cb ON cb.id = s.cleared_by
       WHERE s.id = $1`,
      [strikeId]
    );
    const s = joined.rows[0];
    return {
      id: s.id,
      userId: s.user_id,
      userName: s.user_name,
      rollNo: s.roll_no,
      bookingId: s.booking_id,
      reason: s.reason,
      createdAt: new Date(s.created_at).toISOString(),
      clearedAt: s.cleared_at ? new Date(s.cleared_at).toISOString() : null,
      clearedByName: s.cleared_by_name,
      clearReason: s.clear_reason,
      isActiveWindow: false,
    };
  });
}

export async function listFreeRoomsAt(
  startsAtIso: string,
  endsAtIso: string,
  opts?: { excludeRoomId?: string; requireProjector?: boolean }
): Promise<ConflictAlternative[]> {
  const res = await query<RoomRow>(
    `SELECT r.id, r.slug, r.name, r.location_label, r.capacity, r.has_projector, r.buffer_minutes, r.is_operational, r.status_note
     FROM resources r
     WHERE r.is_operational = true
       AND ($3::uuid IS NULL OR r.id <> $3::uuid)
       AND ($4::boolean = false OR r.has_projector = true)
       AND NOT EXISTS (
         SELECT 1 FROM booking_allocations a
         WHERE a.resource_id = r.id
           AND a.status IN ('held', 'confirmed', 'key_out', 'maintenance')
           AND a.period && tstzrange($1::timestamptz, $2::timestamptz, '[)')
       )
     ORDER BY r.name ASC`,
    [startsAtIso, endsAtIso, opts?.excludeRoomId ?? null, Boolean(opts?.requireProjector)]
  );
  return res.rows.map((r) => ({
    type: "other_room" as const,
    roomId: r.id,
    roomName: r.name,
    startsAt: startsAtIso,
    endsAt: endsAtIso,
    label: `${r.name} at ${formatIstTime12(startsAtIso)}`,
  }));
}

/**
 * Admin override: release any held or confirmed booking (status -> displaced) with a mandatory reason.
 * Refused once the key is out. Frees the slot immediately and writes audit + student notice in one tx.
 */
export async function releaseBookingAsAdmin(
  actor: SessionUser,
  bookingId: string,
  reason: string
): Promise<BookingView> {
  if (actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only Admin can release a booking." });
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new SlotLockError(400, { error: "Enter a reason to release this booking." });
  }

  return withTransaction(async (client) => {
    await runLazyExpiryInTx(client);

    const curRes = await client.query<{
      id: string;
      status: BookingStatus;
      user_id: string;
      purpose: string;
      starts_at: string;
      ends_at: string;
      room_name: string;
      resource_id: string;
    }>(
      `SELECT b.id, b.status, b.user_id, b.purpose, b.starts_at, b.ends_at, r.name AS room_name, a.resource_id
       FROM bookings b
       JOIN booking_allocations a ON a.booking_id = b.id
       JOIN resources r ON r.id = a.resource_id
       WHERE b.id = $1 FOR UPDATE OF b`,
      [bookingId]
    );
    const cur = curRes.rows[0];
    if (!cur) throw new SlotLockError(404, { error: "Booking not found." });
    if (cur.status !== "held" && cur.status !== "confirmed") {
      throw new SlotLockError(409, {
        error:
          cur.status === "key_out"
            ? "Cannot release a booking once the key is out."
            : `Cannot release booking in status "${cur.status}".`,
        code: "INVALID_TRANSITION",
      });
    }

    await executeTransitionInTx(client, {
      bookingId,
      to: "displaced",
      actor: "admin",
      actorUser: actor,
      reason: cleanReason,
      extraSetSql: `decision_reason = $4, decided_at = now(), decided_by = $5, hold_expires_at = NULL`,
      extraParams: [`Released by admin: ${cleanReason}`, actor.id],
      auditAction: "admin.released",
      auditDetail: `Released ${cur.room_name} ("${cur.purpose}") — ${cleanReason}`,
    });

    const when = formatIstRange12(new Date(cur.starts_at).toISOString(), new Date(cur.ends_at).toISOString());
    await insertNoticeInTx(client, {
      recipientId: cur.user_id,
      bookingId,
      kind: "released",
      text: formatNoticeText("released", {
        roomName: cur.room_name,
        when,
        purpose: cur.purpose,
        reason: cleanReason,
      }),
    });

    const updated = await getBookingById(bookingId, client);
    if (!updated) throw new Error("Failed to reload booking.");
    return updated;
  });
}

/**
 * Admin override: move any held or confirmed booking to another room at the same date and time.
 * Takes advisory transaction locks on BOTH rooms in sorted id order inside one transaction.
 * The PostgreSQL EXCLUDE USING gist constraint decides conflicts (23P01 -> 409 + free rooms).
 * Refuses if the booking needs AV and the target room has no projector. Key code stays unchanged.
 */
export async function moveBookingToRoomAsAdmin(
  actor: SessionUser,
  bookingId: string,
  targetRoomId: string,
  reason: string
): Promise<BookingView> {
  if (actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Only Admin can move a booking." });
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 3) {
    throw new SlotLockError(400, { error: "Enter a reason to move this booking." });
  }

  let moveContext: {
    fromRoomId: string;
    fromRoomName: string;
    startsAtIso: string;
    endsAtIso: string;
    avNeeded: boolean;
  } | null = null;

  const runAttempt = () =>
    withTransaction(async (client) => {
      // Read current room first so we can lock BOTH rooms in deterministic sorted ID order
      const peek = await client.query<{ resource_id: string }>(
        `SELECT resource_id FROM booking_allocations WHERE booking_id = $1`,
        [bookingId]
      );
      if (!peek.rows[0]) {
        throw new SlotLockError(404, { error: "Booking not found." });
      }
      const fromRoomId = peek.rows[0].resource_id;
      const lockIds = Array.from(new Set([fromRoomId, targetRoomId])).sort();
      for (const id of lockIds) {
        await client.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [id]);
      }

      await runLazyExpiryInTx(client);

      const curRes = await client.query<{
        id: string;
        status: BookingStatus;
        user_id: string;
        purpose: string;
        av_needed: boolean;
        starts_at: string;
        ends_at: string;
        resource_id: string;
        room_name: string;
      }>(
        `SELECT b.id, b.status, b.user_id, b.purpose, b.av_needed, b.starts_at, b.ends_at,
                a.resource_id, r.name AS room_name
         FROM bookings b
         JOIN booking_allocations a ON a.booking_id = b.id
         JOIN resources r ON r.id = a.resource_id
         WHERE b.id = $1 FOR UPDATE OF b`,
        [bookingId]
      );
      const cur = curRes.rows[0];
      if (!cur) throw new SlotLockError(404, { error: "Booking not found." });

      const startsAtIso = new Date(cur.starts_at).toISOString();
      const endsAtIso = new Date(cur.ends_at).toISOString();
      moveContext = {
        fromRoomId: cur.resource_id,
        fromRoomName: cur.room_name,
        startsAtIso,
        endsAtIso,
        avNeeded: cur.av_needed,
      };

      if (cur.status !== "held" && cur.status !== "confirmed") {
        throw new SlotLockError(409, {
          error:
            cur.status === "key_out"
              ? "Cannot move a booking once the key is out."
              : `Cannot move booking in status "${cur.status}".`,
          code: "INVALID_TRANSITION",
        });
      }
      if (cur.resource_id === targetRoomId) {
        throw new SlotLockError(400, { error: "Choose a different destination room." });
      }

      const targetRes = await client.query<RoomRow>(
        `SELECT id, slug, name, location_label, capacity, has_projector, buffer_minutes, is_operational, status_note
         FROM resources WHERE id = $1`,
        [targetRoomId]
      );
      const target = targetRes.rows[0];
      if (!target) throw new SlotLockError(404, { error: "Destination room does not exist." });
      if (!target.is_operational) {
        throw new SlotLockError(409, {
          error: `${target.name} is temporarily offline.`,
          code: "ROOM_OFFLINE",
        });
      }
      if (cur.av_needed && !target.has_projector) {
        const alternatives = await listFreeRoomsAt(startsAtIso, endsAtIso, {
          excludeRoomId: cur.resource_id,
          requireProjector: true,
        }).catch(() => []);
        throw new SlotLockError(409, {
          error: `${target.name} has no projector, and this booking needs AV.`,
          code: "AV_UNAVAILABLE",
          alternatives,
        });
      }

      // Update allocation in place — PostgreSQL EXCLUDE USING gist enforces zero overlap atomically!
      await client.query(
        `UPDATE booking_allocations
         SET resource_id = $2, buffer_minutes = $3
         WHERE booking_id = $1`,
        [bookingId, target.id, target.buffer_minutes]
      );

      // Keep key_code unchanged; record override reason on booking
      await client.query(
        `UPDATE bookings
         SET decision_reason = $2, updated_at = now()
         WHERE id = $1`,
        [bookingId, `Moved from ${cur.room_name} to ${target.name}: ${cleanReason}`]
      );

      await writeAudit(
        actor.fullName,
        actor.role,
        actor.id,
        "admin.moved_room",
        `Moved "${cur.purpose}" from ${cur.room_name} to ${target.name} (${formatIstRange12(startsAtIso, endsAtIso)}): ${cleanReason}.`,
        {
          resourceId: target.id,
          bookingId,
          metadata: { fromRoomId: cur.resource_id, fromRoomName: cur.room_name, toRoomId: target.id, toRoomName: target.name, reason: cleanReason },
          client,
        }
      );

      const when = formatIstRange12(startsAtIso, endsAtIso);
      await insertNoticeInTx(client, {
        recipientId: cur.user_id,
        bookingId,
        kind: "moved",
        text: formatNoticeText("moved", {
          roomName: cur.room_name,
          newRoomName: target.name,
          when,
          purpose: cur.purpose,
          reason: cleanReason,
        }),
      });

      const updated = await getBookingById(bookingId, client);
      if (!updated) throw new Error("Failed to reload booking.");
      return updated;
    });

  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await runAttempt();
      } catch (err) {
        if (getPgErrorCode(err) === "40P01") {
          if (attempt === 0) continue;
          throw new SlotLockError(409, {
            error: "Concurrent contention (40P01) while moving rooms. Please try again.",
            code: "OVERLAP_CONFLICT",
            sqlstate: "40P01",
          });
        }
        throw err;
      }
    }
    throw new Error("Unreachable retry exit");
  } catch (err) {
    if (err instanceof SlotLockError) throw err;
    if (isPgExclusionViolation(err)) {
      const ctx = moveContext as {
        fromRoomId: string;
        fromRoomName: string;
        startsAtIso: string;
        endsAtIso: string;
        avNeeded: boolean;
      } | null;
      const alternatives = ctx
        ? await listFreeRoomsAt(ctx.startsAtIso, ctx.endsAtIso, {
            excludeRoomId: ctx.fromRoomId,
            requireProjector: ctx.avNeeded,
          }).catch(() => [])
        : [];
      const altText =
        alternatives.length > 0
          ? ` Free: ${alternatives.map((a) => a.roomName).join(", ")}.`
          : " No other rooms are free at that time.";
      await writeAudit(
        actor.fullName,
        actor.role,
        actor.id,
        "admin.move_conflict_23p01",
        `Blocked move to taken room via EXCLUDE USING gist.`,
        { resourceId: targetRoomId, bookingId, sqlstate: "23P01" }
      ).catch(() => {});
      throw new SlotLockError(409, {
        error: `That room is already taken for this time slot.${altText}`,
        code: "OVERLAP_CONFLICT",
        sqlstate: "23P01",
        alternatives,
      });
    }
    throw err;
  }
}

export async function createMaintenanceBlock(
  actor: SessionUser,
  input: { roomId: string; startsAt: string; endsAt: string; reason: string; displaceExisting: boolean }
): Promise<{
  booking: BookingView;
  displacedBookings: Array<{
    id: string;
    purpose: string;
    userName: string;
    roomId: string;
    roomName: string;
    status: BookingStatus;
    avNeeded: boolean;
    startsAt: string;
    endsAt: string;
  }>;
}> {
  if (actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Admin role is required to block a room." });
  }

  return withTransaction(async (client) => {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1::text))`, [input.roomId]);
    await runLazyExpiryInTx(client);

    const overlapRes = await client.query<{
      id: string;
      purpose: string;
      status: BookingStatus;
      user_id: string;
      user_name: string;
      resource_id: string;
      room_name: string;
      av_needed: boolean;
      starts_at: string;
      ends_at: string;
    }>(
      `SELECT b.id, b.purpose, b.status, b.user_id, u.full_name AS user_name,
              a.resource_id, r.name AS room_name, b.av_needed, b.starts_at, b.ends_at
       FROM booking_allocations a
       JOIN bookings b ON b.id = a.booking_id
       JOIN resources r ON r.id = a.resource_id
       JOIN users u ON u.id = b.user_id
       WHERE a.resource_id = $1
         AND a.status IN ('held', 'confirmed', 'key_out', 'maintenance')
         AND a.period && tstzrange($2::timestamptz, $3::timestamptz, '[)')
       ORDER BY b.starts_at ASC`,
      [input.roomId, input.startsAt, input.endsAt]
    );

    const displacedBookings = overlapRes.rows.map((r) => ({
      id: r.id,
      purpose: r.purpose,
      userName: r.user_name,
      roomId: r.resource_id,
      roomName: r.room_name,
      status: r.status,
      avNeeded: r.av_needed,
      startsAt: new Date(r.starts_at).toISOString(),
      endsAt: new Date(r.ends_at).toISOString(),
    }));

    if (overlapRes.rows.length > 0 && !input.displaceExisting) {
      throw new SlotLockError(409, {
        error: `${overlapRes.rows.length} booking(s) overlap this block. Move or release each booking below, or confirm displacement.`,
        code: "MAINTENANCE_CONFLICT",
        displacedBookings,
      });
    }

    for (const row of overlapRes.rows) {
      if (row.status === "confirmed" || row.status === "held") {
        await executeTransitionInTx(client, {
          bookingId: row.id,
          to: "displaced",
          actor: "admin",
          actorUser: actor,
          reason: input.reason,
          extraSetSql: `decision_reason = $4, hold_expires_at = NULL`,
          extraParams: [`Displaced by maintenance: ${input.reason}`],
          auditAction: row.status === "held" ? "admin.displaced_hold" : "admin.displaced",
        });
        const when = formatIstRange12(new Date(row.starts_at).toISOString(), new Date(row.ends_at).toISOString());
        await insertNoticeInTx(client, {
          recipientId: row.user_id,
          bookingId: row.id,
          kind: "released",
          text: formatNoticeText("released", {
            roomName: row.room_name,
            when,
            purpose: row.purpose,
            reason: `Maintenance block: ${input.reason}`,
          }),
        });
      } else {
        throw new SlotLockError(409, {
          error: `Cannot block room while "${row.purpose}" has status "${row.status}".`,
          code: "MAINTENANCE_CONFLICT",
          displacedBookings,
        });
      }
    }

    const maintRes = await client.query<{ id: string }>(
      `INSERT INTO bookings (user_id, department, starts_at, ends_at, status, purpose)
       VALUES ($1, 'Academic Office', $2::timestamptz, $3::timestamptz, 'maintenance', $4)
       RETURNING id`,
      [actor.id, input.startsAt, input.endsAt, input.reason]
    );
    const maintId = maintRes.rows[0].id;
    await client.query(
      `INSERT INTO booking_allocations (booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
       VALUES ($1, $2, $3::timestamptz, $4::timestamptz, 0, 'maintenance')`,
      [maintId, input.roomId, input.startsAt, input.endsAt]
    );
    await writeAudit(actor.fullName, actor.role, actor.id, "admin.maintenance_block", `Blocked room (${formatIstRange12(input.startsAt, input.endsAt)}): ${input.reason}.`, {
      resourceId: input.roomId,
      bookingId: maintId,
      metadata: { displacedCount: displacedBookings.length },
      client,
    });

    const booking = await getBookingById(maintId, client);
    if (!booking) throw new Error("Failed to load maintenance block.");
    return { booking, displacedBookings };
  });
}

export async function listAuditLogs(limit = 40): Promise<AuditLogEntry[]> {
  const res = await query<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    resource_id: string | null;
    room_name: string | null;
    booking_id: string | null;
    sqlstate: string | null;
    detail: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }>(
    `SELECT l.id, l.actor_name, l.actor_role, l.action, l.resource_id,
            r.name AS room_name, l.booking_id, l.sqlstate, l.detail,
            l.metadata, l.created_at
     FROM audit_logs l LEFT JOIN resources r ON r.id = l.resource_id
     ORDER BY l.created_at DESC LIMIT $1`,
    [limit]
  );

  return res.rows.map((r) => ({
    id: r.id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    action: r.action,
    resourceId: r.resource_id,
    roomName: r.room_name,
    bookingId: r.booking_id,
    sqlstate: r.sqlstate,
    detail: r.detail,
    metadata: r.metadata ?? {},
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

/** Seed a synthetic edge-case row for /lab demos (expired hold or missed key pickup window). */
export async function seedLabScenario(
  actor: SessionUser,
  scenario: "expired_hold" | "no_show_ready" | "key_custody_ready"
): Promise<BookingView> {
  return withTransaction(async (client) => {
    const lh6 = await client.query<{ id: string }>(`SELECT id FROM resources WHERE slug = 'lh-6'`);
    const roomId = lh6.rows[0].id;
    const studentId = "11111111-1111-4111-8111-111111111101";
    const facultyId = "11111111-1111-4111-8111-111111111102";

    // Pick a future offset slot unlikely to clash
    const dayShift = 10 + Math.floor(Math.random() * 40);
    const futureDate = todayIstDate(new Date(Date.now() + dayShift * 86_400_000));

    let startsAt: string;
    let endsAt: string;
    let status: BookingStatus;
    let holdExpiresAt: string | null = null;
    let keyCode: string | null = null;
    let keyValidFrom: string | null = null;
    let keyValidUntil: string | null = null;
    let purpose: string;

    if (scenario === "expired_hold") {
      startsAt = istToIso(futureDate, "18:00");
      endsAt = istToIso(futureDate, "19:00");
      status = "held";
      holdExpiresAt = new Date(Date.now() - 5 * 60_000).toISOString();
      purpose = "Lab test: overdue faculty approval";
    } else if (scenario === "no_show_ready") {
      startsAt = new Date(Date.now() - 35 * 60_000).toISOString();
      endsAt = new Date(Date.now() + 25 * 60_000).toISOString();
      status = "confirmed";
      keyCode = generateKeyCode();
      keyValidFrom = new Date(Date.now() - 50 * 60_000).toISOString();
      keyValidUntil = new Date(Date.now() - 15 * 60_000).toISOString();
      purpose = "Lab test: missed key pickup (no-show)";
    } else {
      startsAt = istToIso(futureDate, "11:00");
      endsAt = istToIso(futureDate, "12:00");
      status = "confirmed";
      keyCode = generateKeyCode();
      keyValidFrom = new Date(Date.now() - 15 * 60_000).toISOString();
      keyValidUntil = new Date(Date.now() + 20 * 60_000).toISOString();
      purpose = "Lab test: key custody handover";
    }

    // Use a separate future room check for no_show_ready so repeated clicks never collide on LH-6
    const targetRoomId =
      scenario === "no_show_ready"
        ? (
            await client.query<{ id: string }>(
              `SELECT id FROM resources r WHERE NOT EXISTS (
                 SELECT 1 FROM booking_allocations a WHERE a.resource_id = r.id
                   AND a.status IN ('held','confirmed','key_out','maintenance')
                   AND a.period && tstzrange($1::timestamptz, $2::timestamptz, '[)')
               ) ORDER BY r.name DESC LIMIT 1`,
              [startsAt, endsAt]
            )
          ).rows[0]?.id ?? roomId
        : roomId;

    const bRes = await client.query<{ id: string }>(
      `INSERT INTO bookings (
         user_id, faculty_id, roll_no, department, starts_at, ends_at,
         status, hold_expires_at, purpose, key_code, key_valid_from, key_valid_until
       ) VALUES ($1,$2,'CS23BTECH1101','Computer Science',$3::timestamptz,$4::timestamptz,$5,$6::timestamptz,$7,$8,$9::timestamptz,$10::timestamptz)
       RETURNING id`,
      [studentId, facultyId, startsAt, endsAt, status, holdExpiresAt, purpose, keyCode, keyValidFrom, keyValidUntil]
    );
    const id = bRes.rows[0].id;
    await client.query(
      `INSERT INTO booking_allocations (booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
       VALUES ($1,$2,$3::timestamptz,$4::timestamptz,0,$5)`,
      [id, targetRoomId, startsAt, endsAt, status]
    );
    await writeAudit(actor.fullName, actor.role, actor.id, `lab.seeded_${scenario}`, `Seeded lab scenario: ${purpose}`, {
      resourceId: targetRoomId,
      bookingId: id,
      client,
    });
    const booking = await getBookingById(id, client);
    if (!booking) throw new Error("Failed to load lab scenario.");
    return booking;
  });
}

async function resetDemoDataInTx(
  client: PoolClient,
  actor: SessionUser,
  auditAction = "demo.reset"
): Promise<{ rooms: number; users: number; bookings: number; strikes: number }> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtext('slotlock:reset-rooms'))`);
  await client.query(`DELETE FROM notices`);
  await client.query(`DELETE FROM audit_logs`);
  await client.query(`DELETE FROM strikes`);
  await client.query(`DELETE FROM bookings`);

  await client.query(`
    INSERT INTO users (id, email, full_name, roll_no, role, department) VALUES
      ('11111111-1111-4111-8111-111111111101', 'student@example.org',  'Aarav Kulkarni',  'CS23BTECH1101', 'student',  'Computer Science'),
      ('11111111-1111-4111-8111-111111111106', 'peer@example.org',     'Meera Iyer',      'EE23BTECH1104', 'student',  'Electrical Engineering'),
      ('11111111-1111-4111-8111-111111111102', 'faculty@example.org',  'Dr. Kavita Rao',  NULL,            'faculty',  'Computer Science'),
      ('11111111-1111-4111-8111-111111111105', 'faculty2@example.org', 'Dr. Rohan Menon', NULL,            'faculty',  'Electrical Engineering'),
      ('11111111-1111-4111-8111-111111111104', 'security@example.org', 'Security Desk',   NULL,            'security', 'Campus Security'),
      ('11111111-1111-4111-8111-111111111103', 'admin@example.org',    'Room Office',     NULL,            'admin',    'Academic Office')
    ON CONFLICT (id) DO UPDATE SET
      email = EXCLUDED.email, full_name = EXCLUDED.full_name,
      roll_no = EXCLUDED.roll_no, role = EXCLUDED.role, department = EXCLUDED.department
  `);

  await client.query(`
    DO $$
    DECLARE
      today_ist    DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
      floor_hh     TIMESTAMPTZ := date_trunc('hour', now()) + floor(extract(minute FROM now()) / 30) * interval '30 minutes';
      open_s       TIMESTAMPTZ;
      open_ist_min INT;
    BEGIN
      IF now() BETWEEN floor_hh - interval '15 minutes' AND floor_hh + interval '20 minutes' THEN
        open_s := floor_hh;
      ELSE
        open_s := floor_hh + interval '30 minutes';
      END IF;
      open_ist_min := (extract(hour FROM (open_s AT TIME ZONE 'Asia/Kolkata')) * 60
                     + extract(minute FROM (open_s AT TIME ZONE 'Asia/Kolkata')))::int;

      IF open_ist_min >= 480 AND open_ist_min <= 1260 THEN
        INSERT INTO bookings (
          id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
          av_needed, cost_estimate_inr, cost_breakdown, status, purpose,
          decision_reason, decided_at, decided_by,
          key_code, key_valid_from, key_valid_until, idempotency_key
        ) VALUES (
          '33333333-3333-4333-8333-333333333303',
          '11111111-1111-4111-8111-111111111101',
          '11111111-1111-4111-8111-111111111102',
          'CS23BTECH1101', 'Computer Science',
          open_s, open_s + interval '60 minutes',
          true, 534, '{"note":"Open key pickup demo"}'::jsonb,
          'confirmed', 'Astronomy club stargazing briefing',
          'Approved for club meet', now() - interval '2 hours', '11111111-1111-4111-8111-111111111102',
          '482715', open_s - interval '15 minutes', open_s + interval '20 minutes',
          'seed-lh5-open-window'
        );
        INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
        VALUES ('44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222205',
                open_s, open_s + interval '60 minutes', 0, 'confirmed');
      END IF;

      INSERT INTO bookings (
        id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, purpose,
        decision_reason, decided_at, decided_by,
        key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by,
        key_returned_at, key_returned_by, room_condition, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333301',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111102',
        'EE23BTECH1104', 'Electrical Engineering',
        date_trunc('minute', now() - interval '4 hours'),
        date_trunc('minute', now() - interval '3 hours'),
        true, 0, 'returned', 'OS lab doubt-clearing session',
        'Approved', now() - interval '12 hours', '11111111-1111-4111-8111-111111111102',
        '248190',
        date_trunc('minute', now() - interval '255 minutes'),
        date_trunc('minute', now() - interval '220 minutes'),
        date_trunc('minute', now() - interval '245 minutes'), '11111111-1111-4111-8111-111111111104',
        date_trunc('minute', now() - interval '182 minutes'), '11111111-1111-4111-8111-111111111104',
        'fine', 'seed-lh1-returned'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201',
              date_trunc('minute', now() - interval '4 hours'), date_trunc('minute', now() - interval '3 hours'), 0, 'returned');

      INSERT INTO bookings (
        id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, purpose,
        decision_reason, decided_at, decided_by,
        key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333302',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111102',
        'EE23BTECH1104', 'Electrical Engineering',
        date_trunc('minute', now() - interval '100 minutes'),
        date_trunc('minute', now() - interval '40 minutes'),
        false, 0, 'key_out', 'Robotics club wiring session',
        'Approved', now() - interval '8 hours', '11111111-1111-4111-8111-111111111102',
        '519304',
        date_trunc('minute', now() - interval '115 minutes'),
        date_trunc('minute', now() - interval '80 minutes'),
        date_trunc('minute', now() - interval '105 minutes'), '11111111-1111-4111-8111-111111111104',
        'seed-lh1-overdue'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201',
              date_trunc('minute', now() - interval '100 minutes'), date_trunc('minute', now() - interval '40 minutes'), 0, 'key_out');

      INSERT INTO bookings (
        id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, purpose,
        decision_reason, decided_at, decided_by,
        key_code, key_valid_from, key_valid_until, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333304',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111102',
        'EE23BTECH1104', 'Electrical Engineering',
        date_trunc('minute', now() + interval '90 minutes'),
        date_trunc('minute', now() + interval '150 minutes'),
        true, 534, 'confirmed', 'Distributed systems reading group',
        'Approved', now() - interval '2 hours', '11111111-1111-4111-8111-111111111102',
        '731504',
        date_trunc('minute', now() + interval '75 minutes'),
        date_trunc('minute', now() + interval '110 minutes'),
        'seed-lh1-warned-next'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444404', '33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222201',
              date_trunc('minute', now() + interval '90 minutes'), date_trunc('minute', now() + interval '150 minutes'), 0, 'confirmed');

      INSERT INTO bookings (
        id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, purpose,
        decision_reason, decided_at, decided_by,
        key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333308',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111102',
        'EE23BTECH1104', 'Electrical Engineering',
        date_trunc('minute', now() - interval '25 minutes'),
        date_trunc('minute', now() + interval '35 minutes'),
        false, 0, 'key_out', 'Photography club print critique',
        'Approved', now() - interval '4 hours', '11111111-1111-4111-8111-111111111102',
        '604218',
        date_trunc('minute', now() - interval '40 minutes'),
        date_trunc('minute', now() - interval '5 minutes'),
        date_trunc('minute', now() - interval '20 minutes'), '11111111-1111-4111-8111-111111111104',
        'seed-lh6-active-key-out'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444408', '33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222206',
              date_trunc('minute', now() - interval '25 minutes'), date_trunc('minute', now() + interval '35 minutes'), 0, 'key_out');

      INSERT INTO bookings (
        id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, hold_expires_at, purpose, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333305',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111102',
        'EE23BTECH1104', 'Electrical Engineering',
        date_trunc('minute', now() + interval '4 hours'),
        date_trunc('minute', now() + interval '5 hours'),
        false, 217, 'held', now() + interval '2 hours',
        'Placement mock interview debrief', 'seed-lh2-pending-kavita'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444405', '33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222202',
              date_trunc('minute', now() + interval '4 hours'), date_trunc('minute', now() + interval '5 hours'), 0, 'held');

      INSERT INTO bookings (
        id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, hold_expires_at, purpose, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333306',
        '11111111-1111-4111-8111-111111111106',
        '11111111-1111-4111-8111-111111111105',
        'EE23BTECH1104', 'Electrical Engineering',
        date_trunc('minute', now() + interval '6 hours'),
        date_trunc('minute', now() + interval '7 hours'),
        true, 534, 'held', now() + interval '4 hours',
        'PCB layout workshop rehearsal', 'seed-lh3-pending-rohan'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444406', '33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222203',
              date_trunc('minute', now() + interval '6 hours'), date_trunc('minute', now() + interval '7 hours'), 0, 'held');

      INSERT INTO bookings (
        id, user_id, roll_no, department, starts_at, ends_at,
        av_needed, cost_estimate_inr, status, purpose, idempotency_key
      ) VALUES (
        '33333333-3333-4333-8333-333333333307',
        '11111111-1111-4111-8111-111111111103',
        NULL, 'Academic Office',
        date_trunc('minute', now() - interval '2 hours'),
        date_trunc('minute', now() + interval '6 hours'),
        false, 0, 'maintenance', 'Acoustic panel repair', 'seed-lh4-maintenance'
      );
      INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
      VALUES ('44444444-4444-4444-8444-444444444407', '33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222204',
              date_trunc('minute', now() - interval '2 hours'), date_trunc('minute', now() + interval '6 hours'), 0, 'maintenance');

      INSERT INTO strikes (id, user_id, booking_id, reason, created_at)
      VALUES ('66666666-6666-4666-8666-666666666601', '11111111-1111-4111-8111-111111111106', NULL,
              'Previous semester: room left uncleaned after club meeting', now() - interval '9 days');

      INSERT INTO demo_meta (key, value, last_active_at, updated_at)
      VALUES ('last_reset_ist_date', today_ist::text, now(), now())
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, last_active_at = now(), updated_at = now();
    END $$;
  `);

  await writeAudit(
    actor.fullName,
    actor.role,
    actor.id,
    auditAction,
    auditAction === "demo.daily_auto_reset"
      ? "First request of new IST day reset demo register relative to now()."
      : "Reset demo register relative to now().",
    { client }
  );

  const r = await client.query<{ rooms: number; users: number; bookings: number; strikes: number }>(
    `SELECT (SELECT count(*)::int FROM resources) AS rooms,
            (SELECT count(*)::int FROM users) AS users,
            (SELECT count(*)::int FROM bookings) AS bookings,
            (SELECT count(*)::int FROM strikes) AS strikes`
  );
  return r.rows[0];
}

export async function resetDemoData(actor: SessionUser): Promise<{ rooms: number; users: number; bookings: number; strikes: number; resetAt: string }> {
  let counts: { rooms: number; users: number; bookings: number; strikes: number } | undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      counts = await withTransaction((client) => resetDemoDataInTx(client, actor, "demo.reset"));
      break;
    } catch (err) {
      if (getPgErrorCode(err) === "40P01" && attempt === 0) continue;
      throw err;
    }
  }
  if (!counts) throw new Error("Failed to reset demo data.");
  lastCheckedIstDate = todayIstDate();
  lastTouchMs = Date.now();
  return { ...counts, resetAt: new Date().toISOString() };
}
