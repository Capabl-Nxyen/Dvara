export type UserRole = "student" | "club_rep" | "admin";

export type ResourceCategory = "sports" | "room" | "lab_equipment";

export type BookingStatus =
  | "held"
  | "confirmed"
  | "checked_in"
  | "cancelled"
  | "expired"
  | "no_show"
  | "maintenance";

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  department: string;
}

export interface Resource {
  id: string;
  slug: string;
  name: string;
  category: ResourceCategory;
  locationLabel: string;
  description: string;
  capacityLabel: string;
  bufferMinutes: number;
  maxDurationMinutes: number;
  isOperational: boolean;
  statusNote: string | null;
  isAddOn: boolean;
}

export interface AllocationView {
  id: string;
  bookingId: string;
  resourceId: string;
  resourceName: string;
  resourceSlug: string;
  startsAt: string;
  endsAt: string;
  effectiveUntil: string;
  bufferMinutes: number;
  status: BookingStatus;
  purpose: string;
  teamTag: string | null;
  userId: string;
  userName: string;
  userRole: UserRole;
  holdExpiresAt: string | null;
  isExpiredHold: boolean;
}

export interface FreeSlot {
  startsAt: string;
  endsAt: string;
  label: string;
}

export interface BookingView {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  userRole: UserRole;
  startsAt: string;
  endsAt: string;
  status: BookingStatus;
  holdExpiresAt: string | null;
  isExpiredHold: boolean;
  purpose: string;
  teamTag: string | null;
  idempotencyKey: string | null;
  cancelledReason: string | null;
  createdAt: string;
  updatedAt: string;
  allocations: Array<{
    id: string;
    resourceId: string;
    resourceName: string;
    resourceSlug: string;
    locationLabel: string;
    bufferMinutes: number;
    effectiveUntil: string;
    status: BookingStatus;
  }>;
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceId: string | null;
  resourceName: string | null;
  bookingId: string | null;
  sqlstate: string | null;
  detail: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AvailabilityResponse {
  resource: Resource;
  dateIst: string;
  allocations: AllocationView[];
  freeSlots: FreeSlot[];
  serverTime: string;
}

export interface ConflictPayload {
  error: string;
  code: "OVERLAP_CONFLICT" | "MAINTENANCE_CONFLICT" | "RESOURCE_OFFLINE" | "INVALID_TRANSITION";
  sqlstate?: string;
  conflictingResource?: { id: string; name: string; bufferMinutes: number };
  conflictingWindow?: { startsAt: string; endsAt: string };
  nearestFreeSlots?: FreeSlot[];
  displacedBookings?: Array<{ id: string; purpose: string; userName: string; startsAt: string; endsAt: string }>;
}

export interface SweepResult {
  sweptCount: number;
  bookingIds: string[];
  ranAt: string;
}

export const ACTIVE_BOOKING_STATUSES: readonly BookingStatus[] = [
  "held",
  "confirmed",
  "checked_in",
  "maintenance",
] as const;

export const DEMO_USERS: Record<UserRole, SessionUser> = {
  student: {
    id: "11111111-1111-4111-8111-111111111101",
    email: "student@example.org",
    fullName: "Aarav Kulkarni",
    role: "student",
    department: "Computer Science",
  },
  club_rep: {
    id: "11111111-1111-4111-8111-111111111102",
    email: "clubrep@example.org",
    fullName: "Diya Nair (Club Rep)",
    role: "club_rep",
    department: "Sports & Cultural Council",
  },
  admin: {
    id: "11111111-1111-4111-8111-111111111103",
    email: "admin@example.org",
    fullName: "Sports Complex Admin",
    role: "admin",
    department: "SNCC Operations",
  },
};
