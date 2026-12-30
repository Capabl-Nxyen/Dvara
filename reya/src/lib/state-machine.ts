import type { BookingStatus, UserRole } from "./types";

export type TransitionActor = UserRole | "system";

export interface TransitionRule {
  from: BookingStatus;
  to: BookingStatus;
  allowedActors: readonly TransitionActor[];
  releasesSlot: boolean;
  description: string;
}

/**
 * Single authoritative state-machine table for classroom bookings.
 * Exact moves:
 *   held      -> confirmed | rejected | expired | cancelled | displaced
 *   confirmed -> key_out | no_show | cancelled | displaced
 *   key_out   -> returned
 */
export const ALLOWED_TRANSITIONS: readonly TransitionRule[] = [
  {
    from: "held",
    to: "confirmed",
    allowedActors: ["faculty", "admin"],
    releasesSlot: false,
    description: "Faculty approves request and issues 6-digit key code",
  },
  {
    from: "held",
    to: "rejected",
    allowedActors: ["faculty", "admin"],
    releasesSlot: true,
    description: "Faculty rejects request with reason and frees slot",
  },
  {
    from: "held",
    to: "expired",
    allowedActors: ["system", "admin"],
    releasesSlot: true,
    description: "No faculty decision before expiry deadline; slot freed",
  },
  {
    from: "held",
    to: "cancelled",
    allowedActors: ["student", "admin"],
    releasesSlot: true,
    description: "Student cancels pending request and frees slot",
  },
  {
    from: "held",
    to: "displaced",
    allowedActors: ["admin"],
    releasesSlot: true,
    description: "Released by an admin override with reason and frees slot",
  },
  {
    from: "confirmed",
    to: "key_out",
    allowedActors: ["security", "admin"],
    releasesSlot: false,
    description: "Security verifies key code and hands over room key",
  },
  {
    from: "confirmed",
    to: "no_show",
    allowedActors: ["system", "security", "admin"],
    releasesSlot: true,
    description: "Key not collected within 20 min of start; slot freed + 1 strike",
  },
  {
    from: "confirmed",
    to: "cancelled",
    allowedActors: ["student", "admin"],
    releasesSlot: true,
    description: "Booking cancelled before key pickup; slot freed",
  },
  {
    from: "confirmed",
    to: "displaced",
    allowedActors: ["admin"],
    releasesSlot: true,
    description: "Displaced by an admin maintenance override",
  },
  {
    from: "key_out",
    to: "returned",
    allowedActors: ["security", "admin"],
    releasesSlot: true,
    description: "Key returned to Security Desk with room condition recorded",
  },
] as const;

export const BLOCKING_SLOT_STATUSES: readonly BookingStatus[] = [
  "held",
  "confirmed",
  "key_out",
  "maintenance",
] as const;

export function isBlockingStatus(status: BookingStatus): boolean {
  return BLOCKING_SLOT_STATUSES.includes(status);
}

export function findTransitionRule(
  from: BookingStatus,
  to: BookingStatus
): TransitionRule | undefined {
  return ALLOWED_TRANSITIONS.find((r) => r.from === from && r.to === to);
}

export function canTransition(
  from: BookingStatus,
  to: BookingStatus,
  actor: TransitionActor
): { allowed: boolean; rule?: TransitionRule; reason?: string } {
  const rule = findTransitionRule(from, to);
  if (!rule) {
    return {
      allowed: false,
      reason: `Cannot move booking from "${from}" to "${to}".`,
    };
  }
  if (!rule.allowedActors.includes(actor)) {
    return {
      allowed: false,
      rule,
      reason: `Role "${actor}" cannot move booking from "${from}" to "${to}".`,
    };
  }
  return { allowed: true, rule };
}
