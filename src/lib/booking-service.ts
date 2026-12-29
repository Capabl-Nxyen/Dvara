import type { PoolClient } from "pg";
import {
  getPgErrorCode,
  getPgErrorDetail,
  isPgExclusionViolation,
  isPgUniqueViolation,
  query,
  withTransaction,
} from "./db";
import {
  formatIstRange,
  getDayBoundsIso,
  istToIso,
  todayIstDate,
} from "./time";
import type {
  AllocationView,
  AuditLogEntry,
  AvailabilityResponse,
  BookingStatus,
  BookingView,
  ConflictPayload,
  FreeSlot,
  Resource,
  ResourceCategory,
  SessionUser,
  SweepResult,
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

interface ResourceRow {
  id: string;
  slug: string;
  name: string;
  category: ResourceCategory;
  location_label: string;
  description: string;
  capacity_label: string;
  buffer_minutes: number;
  max_duration_m: number;
  is_operational: boolean;
  status_note: string | null;
  is_add_on: boolean;
}

function mapResource(row: ResourceRow): Resource {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    locationLabel: row.location_label,
    description: row.description,
    capacityLabel: row.capacity_label,
    bufferMinutes: row.buffer_minutes,
    maxDurationMinutes: row.max_duration_m,
    isOperational: row.is_operational,
    statusNote: row.status_note,
    isAddOn: row.is_add_on,
  };
}

export async function listResources(category?: ResourceCategory): Promise<Resource[]> {
  const params: unknown[] = [];
  let sql = `
    SELECT id, slug, name, category, location_label, description,
           capacity_label, buffer_minutes, max_duration_m,
           is_operational, status_note, is_add_on
    FROM resources
  `;
  if (category) {
    params.push(category);
    sql += ` WHERE category = $1`;
  }
  sql += ` ORDER BY is_add_on ASC, category ASC, name ASC`;
  const res = await query<ResourceRow>(sql, params);
  return res.rows.map(mapResource);
}

export async function getResourceById(resourceId: string): Promise<Resource | null> {
  const res = await query<ResourceRow>(
    `SELECT id, slug, name, category, location_label, description,
            capacity_label, buffer_minutes, max_duration_m,
            is_operational, status_note, is_add_on
     FROM resources WHERE id = $1`,
    [resourceId]
  );
  return res.rows[0] ? mapResource(res.rows[0]) : null;
}

interface AllocationRow {
  id: string;
  booking_id: string;
  resource_id: string;
  resource_name: string;
  resource_slug: string;
  starts_at: string;
  ends_at: string;
  effective_until: string;
  buffer_minutes: number;
  status: BookingStatus;
  purpose: string;
  team_tag: string | null;
  user_id: string;
  user_name: string;
  user_role: SessionUser["role"];
  hold_expires_at: string | null;
  is_expired_hold: boolean;
}

function mapAllocation(row: AllocationRow): AllocationView {
  return {
    id: row.id,
    bookingId: row.booking_id,
    resourceId: row.resource_id,
    resourceName: row.resource_name,
    resourceSlug: row.resource_slug,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    effectiveUntil: new Date(row.effective_until).toISOString(),
    bufferMinutes: row.buffer_minutes,
    status: row.status,
    purpose: row.purpose,
    teamTag: row.team_tag,
    userId: row.user_id,
    userName: row.user_name,
    userRole: row.user_role,
    holdExpiresAt: row.hold_expires_at ? new Date(row.hold_expires_at).toISOString() : null,
    isExpiredHold: Boolean(row.is_expired_hold),
  };
}

function computeFreeSlots(
  dateIst: string,
  allocations: AllocationView[],
  durationMinutes: number,
  bufferMinutes: number,
  limit = 4,
  preferAfterIso?: string
): FreeSlot[] {
  const { dayStartIso, dayEndIso } = getDayBoundsIso(dateIst);
  const startBound = new Date(dayStartIso).getTime();
  const endBound = new Date(dayEndIso).getTime();
  const active = allocations
    .filter((a) => ["held", "confirmed", "checked_in", "maintenance"].includes(a.status))
    .map((a) => ({
      start: new Date(a.startsAt).getTime(),
      end: new Date(a.effectiveUntil).getTime(),
    }));

  const preferMs = preferAfterIso ? new Date(preferAfterIso).getTime() : startBound;
  const stepMs = 30 * 60_000;
  const durMs = Math.max(30, durationMinutes) * 60_000;
  const bufMs = Math.max(0, bufferMinutes) * 60_000;

  const candidates: Array<{ start: number; end: number; dist: number }> = [];
  for (let t = startBound; t + durMs <= endBound; t += stepMs) {
    const candidateEffectiveEnd = t + durMs + bufMs;
    const overlaps = active.some((a) => t < a.end && candidateEffectiveEnd > a.start);
    if (!overlaps) {
      candidates.push({
        start: t,
        end: t + durMs,
        dist: Math.abs(t - preferMs) + (t < preferMs ? 15 * 60_000 : 0),
      });
    }
  }

  // Sort closest to preferred time first, keep distinct non-overlapping suggestions when possible
  candidates.sort((a, b) => a.dist - b.dist);
  const picked: FreeSlot[] = [];
  for (const c of candidates) {
    if (picked.length >= limit) break;
    const startsAt = new Date(c.start).toISOString();
    const endsAt = new Date(c.end).toISOString();
    if (picked.some((p) => new Date(p.startsAt).getTime() === c.start)) continue;
    picked.push({ startsAt, endsAt, label: formatIstRange(startsAt, endsAt) });
  }
  return picked.sort(
    (a, b) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime()
  );
}

export async function getResourceAvailability(
  resourceId: string,
  dateIst: string
): Promise<AvailabilityResponse> {
  const resource = await getResourceById(resourceId);
  if (!resource) {
    throw new SlotLockError(404, { error: "Resource not found." });
  }

  const { dayStartIso, dayEndIso } = getDayBoundsIso(dateIst);
  // Uses the GiST index idx_alloc_resource_period via period && tstzrange(...)
  const res = await query<AllocationRow>(
    `SELECT a.id, a.booking_id, a.resource_id, r.name AS resource_name, r.slug AS resource_slug,
            a.starts_at, a.ends_at, a.effective_until, a.buffer_minutes, a.status,
            b.purpose, b.team_tag, b.user_id, u.full_name AS user_name, u.role AS user_role,
            b.hold_expires_at,
            (a.status = 'held' AND b.hold_expires_at IS NOT NULL AND b.hold_expires_at < now()) AS is_expired_hold
     FROM booking_allocations a
     JOIN bookings b ON b.id = a.booking_id
     JOIN resources r ON r.id = a.resource_id
     JOIN users u ON u.id = b.user_id
     WHERE a.resource_id = $1
       AND a.status IN ('held', 'confirmed', 'checked_in', 'maintenance')
       AND a.period && tstzrange($2::timestamptz, $3::timestamptz, '[)')
     ORDER BY a.starts_at ASC`,
    [resourceId, dayStartIso, dayEndIso]
  );

  const allocations = res.rows.map(mapAllocation);
  const freeSlots = resource.isOperational
    ? computeFreeSlots(dateIst, allocations, 60, resource.bufferMinutes, 6, istToIso(dateIst, "17:00"))
    : [];

  return {
    resource,
    dateIst,
    allocations,
    freeSlots,
    serverTime: new Date().toISOString(),
  };
}

interface BookingJoinRow {
  id: string;
  user_id: string;
  user_name: string;
  user_email: string;
  user_role: SessionUser["role"];
  starts_at: string;
  ends_at: string;
  status: BookingStatus;
  hold_expires_at: string | null;
  is_expired_hold: boolean;
  purpose: string;
  team_tag: string | null;
  idempotency_key: string | null;
  cancelled_reason: string | null;
  created_at: string;
  updated_at: string;
  allocations: BookingView["allocations"];
}

function mapBookingJoin(row: BookingJoinRow): BookingView {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userEmail: row.user_email,
    userRole: row.user_role,
    startsAt: new Date(row.starts_at).toISOString(),
    endsAt: new Date(row.ends_at).toISOString(),
    status: row.status,
    holdExpiresAt: row.hold_expires_at ? new Date(row.hold_expires_at).toISOString() : null,
    isExpiredHold: Boolean(row.is_expired_hold),
    purpose: row.purpose,
    teamTag: row.team_tag,
    idempotencyKey: row.idempotency_key,
    cancelledReason: row.cancelled_reason,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    allocations: row.allocations.map((a) => ({
      ...a,
      effectiveUntil: new Date(a.effectiveUntil).toISOString(),
    })),
  };
}

export async function getBookingById(bookingId: string, client?: PoolClient): Promise<BookingView | null> {
  const exec = client ? client.query.bind(client) : query;
  const res = await exec<BookingJoinRow>(
    `SELECT b.id, b.user_id, u.full_name AS user_name, u.email AS user_email, u.role AS user_role,
            b.starts_at, b.ends_at, b.status, b.hold_expires_at,
            (b.status = 'held' AND b.hold_expires_at IS NOT NULL AND b.hold_expires_at < now()) AS is_expired_hold,
            b.purpose, b.team_tag, b.idempotency_key, b.cancelled_reason, b.created_at, b.updated_at,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', a.id,
                  'resourceId', a.resource_id,
                  'resourceName', r.name,
                  'resourceSlug', r.slug,
                  'locationLabel', r.location_label,
                  'bufferMinutes', a.buffer_minutes,
                  'effectiveUntil', a.effective_until,
                  'status', a.status
                ) ORDER BY r.is_add_on ASC, r.name ASC
              ) FILTER (WHERE a.id IS NOT NULL),
              '[]'::json
            ) AS allocations
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     LEFT JOIN booking_allocations a ON a.booking_id = b.id
     LEFT JOIN resources r ON r.id = a.resource_id
     WHERE b.id = $1
     GROUP BY b.id, u.full_name, u.email, u.role`,
    [bookingId]
  );
  return res.rows[0] ? mapBookingJoin(res.rows[0]) : null;
}

export async function listBookings(filters: {
  userId?: string;
  resourceId?: string;
  dateIst?: string;
  includeInactive?: boolean;
  limit?: number;
}): Promise<BookingView[]> {
  const where: string[] = [];
  const params: unknown[] = [];

  if (filters.userId) {
    params.push(filters.userId);
    where.push(`b.user_id = $${params.length}`);
  }
  if (filters.resourceId) {
    params.push(filters.resourceId);
    where.push(
      `EXISTS (SELECT 1 FROM booking_allocations fa WHERE fa.booking_id = b.id AND fa.resource_id = $${params.length})`
    );
  }
  if (filters.dateIst) {
    const { dayStartIso, dayEndIso } = getDayBoundsIso(filters.dateIst);
    params.push(dayStartIso, dayEndIso);
    where.push(
      `tstzrange(b.starts_at, b.ends_at, '[)') && tstzrange($${params.length - 1}::timestamptz, $${params.length}::timestamptz, '[)')`
    );
  }
  if (!filters.includeInactive) {
    where.push(`b.status IN ('held', 'confirmed', 'checked_in', 'maintenance')`);
  }

  params.push(filters.limit ?? 50);
  const res = await query<BookingJoinRow>(
    `SELECT b.id, b.user_id, u.full_name AS user_name, u.email AS user_email, u.role AS user_role,
            b.starts_at, b.ends_at, b.status, b.hold_expires_at,
            (b.status = 'held' AND b.hold_expires_at IS NOT NULL AND b.hold_expires_at < now()) AS is_expired_hold,
            b.purpose, b.team_tag, b.idempotency_key, b.cancelled_reason, b.created_at, b.updated_at,
            COALESCE(
              json_agg(
                json_build_object(
                  'id', a.id,
                  'resourceId', a.resource_id,
                  'resourceName', r.name,
                  'resourceSlug', r.slug,
                  'locationLabel', r.location_label,
                  'bufferMinutes', a.buffer_minutes,
                  'effectiveUntil', a.effective_until,
                  'status', a.status
                ) ORDER BY r.is_add_on ASC, r.name ASC
              ) FILTER (WHERE a.id IS NOT NULL),
              '[]'::json
            ) AS allocations
     FROM bookings b
     JOIN users u ON u.id = b.user_id
     LEFT JOIN booking_allocations a ON a.booking_id = b.id
     LEFT JOIN resources r ON r.id = a.resource_id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     GROUP BY b.id, u.full_name, u.email, u.role
     ORDER BY b.starts_at ASC, b.created_at DESC
     LIMIT $${params.length}`,
    params
  );

  return res.rows.map(mapBookingJoin);
}

async function writeAudit(
  actor: SessionUser,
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
      actor.id,
      actor.fullName,
      actor.role,
      action,
      opts?.resourceId ?? null,
      opts?.bookingId ?? null,
      opts?.sqlstate ?? null,
      detail,
      JSON.stringify(opts?.metadata ?? {}),
    ]
  );
}

async function sweepExpiredHoldsInTx(client: PoolClient): Promise<string[]> {
  const expired = await client.query<{ id: string }>(
    `UPDATE bookings
     SET status = 'expired', updated_at = now(), cancelled_reason = 'Tentative hold expired'
     WHERE status = 'held' AND hold_expires_at < now()
     RETURNING id`
  );
  const ids = expired.rows.map((r) => r.id);
  if (ids.length > 0) {
    await client.query(
      `UPDATE booking_allocations
       SET status = 'expired'
       WHERE booking_id = ANY($1::uuid[]) AND status = 'held'`,
      [ids]
    );
  }
  return ids;
}

export async function sweepExpiredHolds(actor: SessionUser): Promise<SweepResult> {
  const ids = await withTransaction(async (client) => {
    const swept = await sweepExpiredHoldsInTx(client);
    if (swept.length > 0) {
      await writeAudit(
        actor,
        "holds.swept",
        `Expired ${swept.length} stale tentative hold(s) and released slots back into active inventory.`,
        { metadata: { bookingIds: swept }, client }
      );
    }
    return swept;
  });

  return {
    sweptCount: ids.length,
    bookingIds: ids,
    ranAt: new Date().toISOString(),
  };
}

export interface CreateBookingInput {
  resourceIds: string[];
  startsAt: string;
  endsAt: string;
  purpose: string;
  teamTag?: string | null;
  mode: "confirmed" | "held";
  holdMinutes?: number;
  idempotencyKey?: string;
  runOpportunisticSweep?: boolean;
}

export async function createBooking(
  actor: SessionUser,
  input: CreateBookingInput
): Promise<{ booking: BookingView; idempotentReplay: boolean; sweptBeforeInsert: number }> {
  // Sorted order guarantees deterministic lock acquisition and prevents multi-resource deadlocks
  const uniqueResourceIds = [...new Set(input.resourceIds)].sort();

  // Fast idempotency lookup before opening a write transaction
  if (input.idempotencyKey) {
    const existing = await query<{ id: string }>(
      `SELECT id FROM bookings WHERE idempotency_key = $1`,
      [input.idempotencyKey]
    );
    if (existing.rows[0]) {
      const booking = await getBookingById(existing.rows[0].id);
      if (booking) {
        return { booking, idempotentReplay: true, sweptBeforeInsert: 0 };
      }
    }
  }

  // Track which resource was being allocated when an exclusion violation fires
  let activeResource: ResourceRow | undefined;

  const runAttempt = () =>
    withTransaction(async (client) => {
      // Acquire per-resource advisory transaction locks in sorted ID order first
      for (const rid of uniqueResourceIds) {
        await client.query("SELECT pg_advisory_xact_lock(hashtext($1::text))", [rid]);
      }

      // Opportunistically clear expired holds so stale rows don't falsely reject a booking
      let sweptIds: string[] = [];
      if (input.runOpportunisticSweep !== false) {
        sweptIds = await sweepExpiredHoldsInTx(client);
      }

      const resourcesRes = await client.query<ResourceRow>(
        `SELECT id, slug, name, category, location_label, description,
                capacity_label, buffer_minutes, max_duration_m,
                is_operational, status_note, is_add_on
         FROM resources
         WHERE id = ANY($1::uuid[])
         ORDER BY is_add_on ASC, id ASC`,
        [uniqueResourceIds]
      );

      if (resourcesRes.rows.length !== uniqueResourceIds.length) {
        throw new SlotLockError(404, { error: "One or more selected resources do not exist." });
      }

      for (const r of resourcesRes.rows) {
        if (!r.is_operational) {
          throw new SlotLockError(409, {
            error: `${r.name} is currently offline${r.status_note ? ` (${r.status_note})` : ""}.`,
            code: "RESOURCE_OFFLINE",
            conflictingResource: { id: r.id, name: r.name, bufferMinutes: r.buffer_minutes },
          });
        }
      }

      const holdMinutes = input.holdMinutes ?? 15;
      const holdExpiresAt =
        input.mode === "held"
          ? new Date(Date.now() + holdMinutes * 60_000).toISOString()
          : null;

      const bookingRes = await client.query<{ id: string }>(
        `INSERT INTO bookings (user_id, starts_at, ends_at, status, hold_expires_at, purpose, team_tag, idempotency_key)
         VALUES ($1, $2::timestamptz, $3::timestamptz, $4, $5::timestamptz, $6, $7, $8)
         RETURNING id`,
        [
          actor.id,
          input.startsAt,
          input.endsAt,
          input.mode,
          holdExpiresAt,
          input.purpose,
          input.teamTag ?? null,
          input.idempotencyKey ?? null,
        ]
      );

      const bookingId = bookingRes.rows[0].id;

      // Insert one allocation per resource inside the SAME transaction.
      // If ANY resource triggers 23P01, PostgreSQL rolls back the entire bundle atomically.
      for (const r of resourcesRes.rows) {
        activeResource = r;
        await client.query(
          `INSERT INTO booking_allocations (booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
           VALUES ($1, $2, $3::timestamptz, $4::timestamptz, $5, $6)`,
          [bookingId, r.id, input.startsAt, input.endsAt, r.buffer_minutes, input.mode]
        );
      }

      const resourceNames = resourcesRes.rows.map((r) => r.name).join(" + ");
      await writeAudit(
        actor,
        uniqueResourceIds.length > 1 ? "booking.bundle_created" : "booking.created",
        `${input.mode === "held" ? "Held" : "Confirmed"} ${resourceNames} for ${formatIstRange(input.startsAt, input.endsAt)} — "${input.purpose}".`,
        {
          resourceId: resourcesRes.rows[0].id,
          bookingId,
          metadata: {
            resourceIds: uniqueResourceIds,
            mode: input.mode,
            holdMinutes: input.mode === "held" ? holdMinutes : undefined,
            sweptBeforeInsert: sweptIds.length,
          },
          client,
        }
      );

      const booking = await getBookingById(bookingId, client);
      if (!booking) throw new Error("Failed to load inserted booking.");
      return { booking, idempotentReplay: false, sweptBeforeInsert: sweptIds.length };
    });

  try {
    // Retry the transaction once if PostgreSQL reports deadlock_detected (40P01)
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        return await runAttempt();
      } catch (err) {
        if (getPgErrorCode(err) === "40P01") {
          if (attempt === 0) continue;
          await writeAudit(
            actor,
            "booking.deadlock_40p01",
            `Transaction hit deadlock_detected (40P01) twice on ${formatIstRange(input.startsAt, input.endsAt)}; returned HTTP 409.`,
            {
              resourceId: uniqueResourceIds[0] ?? null,
              sqlstate: "40P01",
              metadata: { attemptedResourceIds: uniqueResourceIds },
            }
          ).catch(() => {});
          throw new SlotLockError(409, {
            error: "Concurrent transaction contention (deadlock 40P01). Please retry.",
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

    // Handle idempotency key race cleanly without misreporting a busy slot
    if (isPgUniqueViolation(err) && input.idempotencyKey) {
      const existing = await query<{ id: string }>(
        `SELECT id FROM bookings WHERE idempotency_key = $1`,
        [input.idempotencyKey]
      );
      if (existing.rows[0]) {
        const booking = await getBookingById(existing.rows[0].id);
        if (booking) {
          return { booking, idempotentReplay: true, sweptBeforeInsert: 0 };
        }
      }
    }

    // Kernel-level overlap rejection: SQLSTATE 23P01 (exclusion_violation)
    if (isPgExclusionViolation(err)) {
      const durMin = Math.round(
        (new Date(input.endsAt).getTime() - new Date(input.startsAt).getTime()) / 60_000
      );
      const dateIst = todayIstDate(new Date(input.startsAt));
      let nearestFreeSlots: FreeSlot[] = [];

      if (activeResource) {
        try {
          const avail = await getResourceAvailability(activeResource.id, dateIst);
          nearestFreeSlots = computeFreeSlots(
            dateIst,
            avail.allocations,
            durMin,
            activeResource.buffer_minutes,
            3,
            input.startsAt
          );
        } catch {
          // keep conflict response fast even if suggestion lookup fails
        }
      }

      const detailText =
        uniqueResourceIds.length > 1
          ? `Atomic multi-resource rollback on ${activeResource?.name ?? "resource"} (23P01) for ${formatIstRange(input.startsAt, input.endsAt)}.`
          : `Rejected overlapping booking on ${activeResource?.name ?? "resource"} via EXCLUDE USING gist (23P01) for ${formatIstRange(input.startsAt, input.endsAt)}.`;

      await writeAudit(actor, "booking.conflict_23p01", detailText, {
        resourceId: activeResource?.id ?? null,
        sqlstate: "23P01",
        metadata: {
          pgDetail: getPgErrorDetail(err),
          attemptedResourceIds: uniqueResourceIds,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
        },
      }).catch(() => {});

      const bufferHint =
        activeResource && activeResource.buffer_minutes > 0
          ? ` (Note: includes ${activeResource.buffer_minutes}m turnover buffer enforced in PostgreSQL.)`
          : "";

      throw new SlotLockError(409, {
        error: `Slot conflict on ${activeResource?.name ?? "selected resource"} — blocked atomically by PostgreSQL EXCLUDE USING gist.${bufferHint}`,
        code: "OVERLAP_CONFLICT",
        sqlstate: getPgErrorCode(err) ?? "23P01",
        conflictingResource: activeResource
          ? {
              id: activeResource.id,
              name: activeResource.name,
              bufferMinutes: activeResource.buffer_minutes,
            }
          : undefined,
        conflictingWindow: { startsAt: input.startsAt, endsAt: input.endsAt },
        nearestFreeSlots,
      });
    }

    throw err;
  }
}

export async function transitionBooking(
  actor: SessionUser,
  bookingId: string,
  targetStatus: "confirmed" | "checked_in" | "cancelled" | "no_show",
  reason?: string
): Promise<BookingView> {
  const allowedFrom: Record<typeof targetStatus, BookingStatus[]> = {
    confirmed: ["held"],
    checked_in: ["confirmed", "held"],
    cancelled: ["held", "confirmed", "checked_in", "maintenance"],
    no_show: ["confirmed", "held"],
  };

  return withTransaction(async (client) => {
    const existingRes = await client.query<{
      id: string;
      user_id: string;
      status: BookingStatus;
      purpose: string;
      starts_at: string;
      ends_at: string;
    }>(
      `SELECT id, user_id, status, purpose, starts_at, ends_at FROM bookings WHERE id = $1`,
      [bookingId]
    );
    const existing = existingRes.rows[0];
    if (!existing) {
      throw new SlotLockError(404, { error: "Booking not found." });
    }

    const isOwner = existing.user_id === actor.id;
    const isAdmin = actor.role === "admin";

    if (targetStatus === "no_show" && !isAdmin) {
      throw new SlotLockError(403, { error: "Only an Admin can mark a booking as No-Show." });
    }
    if (existing.status === "maintenance" && !isAdmin) {
      throw new SlotLockError(403, { error: "Only an Admin can modify a maintenance block." });
    }
    if (!isOwner && !isAdmin) {
      throw new SlotLockError(403, { error: "You can only modify your own bookings." });
    }

    // Conditional state transition prevents double-cancels or stale overwrites under concurrency
    const updated = await client.query<{ id: string }>(
      `UPDATE bookings
       SET status = $2,
           cancelled_reason = COALESCE($3, cancelled_reason),
           hold_expires_at = CASE WHEN $2 = 'confirmed' THEN NULL ELSE hold_expires_at END,
           updated_at = now()
       WHERE id = $1 AND status = ANY($4::text[])
       RETURNING id`,
      [bookingId, targetStatus, reason ?? null, allowedFrom[targetStatus]]
    );

    if (updated.rowCount === 0) {
      throw new SlotLockError(409, {
        error: `Cannot transition booking from '${existing.status}' to '${targetStatus}'.`,
        code: "INVALID_TRANSITION",
      });
    }

    await client.query(
      `UPDATE booking_allocations SET status = $2 WHERE booking_id = $1`,
      [bookingId, targetStatus]
    );

    const releasedInventory = targetStatus === "cancelled" || targetStatus === "no_show";
    await writeAudit(
      actor,
      `booking.${targetStatus}`,
      `Transitioned "${existing.purpose}" (${existing.status} → ${targetStatus})${releasedInventory ? " — slot immediately released via partial GiST predicate." : "."}`,
      {
        bookingId,
        metadata: { from: existing.status, to: targetStatus, reason: reason ?? null },
        client,
      }
    );

    const full = await getBookingById(bookingId, client);
    if (!full) throw new Error("Failed to reload booking after transition.");
    return full;
  });
}

export async function createMaintenanceBlock(
  actor: SessionUser,
  input: {
    resourceId: string;
    startsAt: string;
    endsAt: string;
    reason: string;
    displaceExisting: boolean;
  }
): Promise<{
  booking: BookingView;
  displacedBookings: Array<{ id: string; purpose: string; userName: string; startsAt: string; endsAt: string }>;
}> {
  if (actor.role !== "admin") {
    throw new SlotLockError(403, { error: "Admin role is required to create maintenance overrides." });
  }

  const resource = await getResourceById(input.resourceId);
  if (!resource) {
    throw new SlotLockError(404, { error: "Resource not found." });
  }

  try {
    return await withTransaction(async (client) => {
      // Find any active bookings overlapping the proposed maintenance window
      const overlapRes = await client.query<{
        id: string;
        purpose: string;
        status: BookingStatus;
        user_name: string;
        starts_at: string;
        ends_at: string;
      }>(
        `SELECT DISTINCT b.id, b.purpose, b.status, u.full_name AS user_name, b.starts_at, b.ends_at
         FROM booking_allocations a
         JOIN bookings b ON b.id = a.booking_id
         JOIN users u ON u.id = b.user_id
         WHERE a.resource_id = $1
           AND a.status IN ('held', 'confirmed', 'checked_in', 'maintenance')
           AND a.period && tstzrange($2::timestamptz, $3::timestamptz, '[)')
         ORDER BY b.starts_at ASC`,
        [input.resourceId, input.startsAt, input.endsAt]
      );

      const displacedBookings = overlapRes.rows.map((r) => ({
        id: r.id,
        purpose: r.purpose,
        userName: r.user_name,
        startsAt: new Date(r.starts_at).toISOString(),
        endsAt: new Date(r.ends_at).toISOString(),
      }));

      if (overlapRes.rows.length > 0 && !input.displaceExisting) {
        throw new SlotLockError(409, {
          error: `${overlapRes.rows.length} existing booking(s) overlap this maintenance window. Enable "Displace conflicting bookings" to override and flag them for re-homing.`,
          code: "MAINTENANCE_CONFLICT",
          displacedBookings,
        });
      }

      if (overlapRes.rows.length > 0 && input.displaceExisting) {
        const ids = overlapRes.rows.map((r) => r.id);
        await client.query(
          `UPDATE bookings
           SET status = 'cancelled',
               cancelled_reason = $2,
               updated_at = now()
           WHERE id = ANY($1::uuid[])`,
          [ids, `Displaced by maintenance override: ${input.reason}`]
        );
        await client.query(
          `UPDATE booking_allocations SET status = 'cancelled' WHERE booking_id = ANY($1::uuid[])`,
          [ids]
        );
      }

      const maintRes = await client.query<{ id: string }>(
        `INSERT INTO bookings (user_id, starts_at, ends_at, status, purpose, team_tag)
         VALUES ($1, $2::timestamptz, $3::timestamptz, 'maintenance', $4, 'Admin Override')
         RETURNING id`,
        [actor.id, input.startsAt, input.endsAt, input.reason]
      );
      const maintId = maintRes.rows[0].id;

      await client.query(
        `INSERT INTO booking_allocations (booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
         VALUES ($1, $2, $3::timestamptz, $4::timestamptz, 0, 'maintenance')`,
        [maintId, input.resourceId, input.startsAt, input.endsAt]
      );

      await writeAudit(
        actor,
        "admin.maintenance_override",
        `Blocked ${resource.name} (${formatIstRange(input.startsAt, input.endsAt)}) for maintenance: "${input.reason}". Displaced ${displacedBookings.length} booking(s).`,
        {
          resourceId: resource.id,
          bookingId: maintId,
          metadata: { displacedIds: displacedBookings.map((d) => d.id) },
          client,
        }
      );

      const booking = await getBookingById(maintId, client);
      if (!booking) throw new Error("Failed to load maintenance block.");
      return { booking, displacedBookings };
    });
  } catch (err) {
    if (err instanceof SlotLockError) throw err;
    if (isPgExclusionViolation(err)) {
      throw new SlotLockError(409, {
        error: "Maintenance block collided with a concurrent booking write (23P01). Retry with override enabled.",
        code: "OVERLAP_CONFLICT",
        sqlstate: "23P01",
      });
    }
    throw err;
  }
}

export async function listAuditLogs(limit = 30): Promise<AuditLogEntry[]> {
  const res = await query<{
    id: string;
    actor_name: string;
    actor_role: string;
    action: string;
    resource_id: string | null;
    resource_name: string | null;
    booking_id: string | null;
    sqlstate: string | null;
    detail: string;
    metadata: Record<string, unknown>;
    created_at: string;
  }>(
    `SELECT l.id, l.actor_name, l.actor_role, l.action, l.resource_id,
            r.name AS resource_name, l.booking_id, l.sqlstate, l.detail,
            l.metadata, l.created_at
     FROM audit_logs l
     LEFT JOIN resources r ON r.id = l.resource_id
     ORDER BY l.created_at DESC
     LIMIT $1`,
    [limit]
  );

  return res.rows.map((r) => ({
    id: r.id,
    actorName: r.actor_name,
    actorRole: r.actor_role,
    action: r.action,
    resourceId: r.resource_id,
    resourceName: r.resource_name,
    bookingId: r.booking_id,
    sqlstate: r.sqlstate,
    detail: r.detail,
    metadata: r.metadata ?? {},
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function resetDemoData(actor: SessionUser): Promise<{
  resources: number;
  users: number;
  bookings: number;
  resetAt: string;
}> {
  const counts = await withTransaction(async (client) => {
    // Serialize reset cleanly
    await client.query("SELECT pg_advisory_xact_lock(hashtext('slotlock:reset-demo'))");

    await client.query("DELETE FROM audit_logs");
    await client.query("DELETE FROM bookings");

    // Ensure synthetic @example.org users exist
    await client.query(`
      INSERT INTO users (id, email, full_name, role, department) VALUES
        ('11111111-1111-4111-8111-111111111101', 'student@example.org', 'Aarav Kulkarni',       'student',  'Computer Science'),
        ('11111111-1111-4111-8111-111111111102', 'clubrep@example.org', 'Diya Nair (Club Rep)', 'club_rep', 'Sports & Cultural Council'),
        ('11111111-1111-4111-8111-111111111103', 'admin@example.org',   'Sports Complex Admin', 'admin',    'SNCC Operations')
      ON CONFLICT (id) DO UPDATE SET
        email = EXCLUDED.email,
        full_name = EXCLUDED.full_name,
        role = EXCLUDED.role,
        department = EXCLUDED.department
    `);

    // Re-seed relative-to-today IST sample bookings so the grid is never empty
    await client.query(`
      DO $$
      DECLARE
        today_ist DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
      BEGIN
        INSERT INTO bookings (id, user_id, starts_at, ends_at, status, purpose, team_tag, idempotency_key)
        VALUES
          ('33333333-3333-4333-8333-333333333301', '11111111-1111-4111-8111-111111111101',
           ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
           ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
           'confirmed', 'Inter-Hostel Doubles Warmup', 'Kapila Block', 'seed-squash1-1800'),
          ('33333333-3333-4333-8333-333333333302', '11111111-1111-4111-8111-111111111102',
           ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
           ((today_ist + time '20:00') AT TIME ZONE 'Asia/Kolkata'),
           'checked_in', 'Squash Club Ladder Match', 'IITH Squash Club', 'seed-squash1-1900'),
          ('33333333-3333-4333-8333-333333333304', '11111111-1111-4111-8111-111111111102',
           ((today_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata'),
           ((today_ist + time '15:00') AT TIME ZONE 'Asia/Kolkata'),
           'confirmed', 'Elan & nVision Tech Briefing (+ Projector)', 'Lambda Club', 'seed-seminar-buffer'),
          ('33333333-3333-4333-8333-333333333305', '11111111-1111-4111-8111-111111111103',
           ((today_ist + time '06:00') AT TIME ZONE 'Asia/Kolkata'),
           ((today_ist + time '22:00') AT TIME ZONE 'Asia/Kolkata'),
           'maintenance', 'Court Flooring Resurfacing (Scheduled Outage)', 'Estate Maintenance', 'seed-badminton-maint'),
          ('33333333-3333-4333-8333-333333333306', '11111111-1111-4111-8111-111111111101',
           ((today_ist + time '10:00') AT TIME ZONE 'Asia/Kolkata'),
           ((today_ist + time '12:00') AT TIME ZONE 'Asia/Kolkata'),
           'confirmed', 'Rover Chassis Prototype Bracket', 'Robotics Club', 'seed-lab-print');

        INSERT INTO bookings (id, user_id, starts_at, ends_at, status, hold_expires_at, purpose, team_tag, idempotency_key)
        VALUES
          ('33333333-3333-4333-8333-333333333303', '11111111-1111-4111-8111-111111111101',
           ((today_ist + time '17:00') AT TIME ZONE 'Asia/Kolkata'),
           ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
           'held', now() - interval '6 minutes',
           'Tentative Practice (Hold Expired — Ready to Sweep)', 'Demo Hold', 'seed-expired-hold');

        INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
        VALUES
          ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201',
           ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'confirmed'),
          ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201',
           ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '20:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'checked_in'),
          ('44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222202',
           ((today_ist + time '17:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'held'),
          ('44444444-4444-4444-8444-444444444404', '33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222205',
           ((today_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '15:00') AT TIME ZONE 'Asia/Kolkata'), 15, 'confirmed'),
          ('44444444-4444-4444-8444-444444444405', '33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222209',
           ((today_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '15:00') AT TIME ZONE 'Asia/Kolkata'), 10, 'confirmed'),
          ('44444444-4444-4444-8444-444444444406', '33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222204',
           ((today_ist + time '06:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '22:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'maintenance'),
          ('44444444-4444-4444-8444-444444444407', '33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222207',
           ((today_ist + time '10:00') AT TIME ZONE 'Asia/Kolkata'), ((today_ist + time '12:00') AT TIME ZONE 'Asia/Kolkata'), 15, 'confirmed');
      END $$;
    `);

    await writeAudit(
      actor,
      "demo.reset",
      "Reset demo bookings and audit trail back to relative-to-today sample fixtures.",
      { client }
    );

    const res = await client.query<{ resources: number; users: number; bookings: number }>(
      `SELECT (SELECT count(*)::int FROM resources) AS resources,
              (SELECT count(*)::int FROM users) AS users,
              (SELECT count(*)::int FROM bookings) AS bookings`
    );
    return res.rows[0];
  });

  return { ...counts, resetAt: new Date().toISOString() };
}
