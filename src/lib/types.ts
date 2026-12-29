export type UserRole = "student" | "faculty" | "security" | "admin";

export type BookingStatus =
  | "held"
  | "confirmed"
  | "rejected"
  | "expired"
  | "cancelled"
  | "key_out"
  | "no_show"
  | "displaced"
  | "returned"
  | "maintenance";

export type RoomCondition = "fine" | "not_cleaned" | "damaged";

export const BLOCKING_STATUSES: readonly BookingStatus[] = [
  "held",
  "confirmed",
  "key_out",
  "maintenance",
] as const;

export type DemoPersonaKey = "student" | "faculty" | "faculty2" | "security" | "admin";

export interface SessionUser {
  id: string;
  personaKey?: DemoPersonaKey;
  email: string;
  fullName: string;
  rollNo: string | null;
  role: UserRole;
  department: string;
}

export interface NavCounts {
  requests: number;
  bookings: number;
  desk: number;
  notices: number;
}

export type NoticeKind =
  | "request_made"
  | "approved"
  | "rejected"
  | "expired"
  | "released"
  | "moved"
  | "strike_added"
  | "key_overdue";

export interface NoticeView {
  id: string;
  recipientId: string;
  bookingId: string | null;
  kind: NoticeKind;
  text: string;
  createdAt: string;
  readAt: string | null;
  sentAt: string | null;
  attempts: number;
}

export interface DoorSignData {
  room: Room;
  state: "free" | "in_use" | "blocked";
  headline: string;
  upcoming: Array<{
    startsAt: string;
    endsAt: string;
    purpose: string;
    status: BookingStatus;
  }>;
  checkedAt: string;
}

export interface FacultySummary {
  id: string;
  fullName: string;
  email: string;
  department: string;
}

export interface Room {
  id: string;
  slug: string;
  name: string;
  locationLabel: string;
  capacity: number;
  hasProjector: boolean;
  bufferMinutes: number;
  isOperational: boolean;
  statusNote: string | null;
}

export interface CostBreakdown {
  isWeekend: boolean;
  billableDays: number;
  afterFiveHours: number;
  attenderCharge: number;
  avCharge: number;
  totalInr: number;
  summary: string;
}

export interface FreeSlot {
  startsAt: string;
  endsAt: string;
  label: string;
}

export interface RoomAllocationView {
  id: string;
  bookingId: string;
  roomId: string;
  roomName: string;
  startsAt: string;
  endsAt: string;
  effectiveUntil: string;
  status: BookingStatus;
  purpose: string;
  userId: string;
  userName: string;
  rollNo: string | null;
  department: string;
  facultyId: string | null;
  facultyName: string | null;
  holdExpiresAt: string | null;
  isOverdue: boolean;
}

export interface RoomRibbonData {
  room: Room;
  allocations: RoomAllocationView[];
  freeRanges: FreeSlot[];
  nextFreeHour: FreeSlot | null;
}

export interface BookingView {
  id: string;
  roomId: string;
  roomName: string;
  roomLocation: string;
  roomCapacity: number;
  roomHasProjector: boolean;
  userId: string;
  userName: string;
  userEmail: string;
  rollNo: string | null;
  department: string;
  facultyId: string | null;
  facultyName: string | null;
  facultyEmail: string | null;
  startsAt: string;
  endsAt: string;
  avNeeded: boolean;
  costEstimateInr: number;
  costBreakdown: CostBreakdown | null;
  status: BookingStatus;
  holdExpiresAt: string | null;
  purpose: string;
  decisionReason: string | null;
  decidedAt: string | null;
  nudgeCount: number;
  lastNodgedAt?: string | null;
  lastNudgedAt: string | null;
  keyCode: string | null;
  keyValidFrom: string | null;
  keyValidUntil: string | null;
  keyFailedAttempts: number;
  keyLocked: boolean;
  keyIssuedAt: string | null;
  keyReturnedAt: string | null;
  roomCondition: RoomCondition | null;
  conditionNote: string | null;
  isOverdue: boolean;
  overdueWarning: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StrikeRecord {
  id: string;
  userId: string;
  userName: string;
  rollNo: string | null;
  bookingId: string | null;
  reason: string;
  createdAt: string;
  clearedAt: string | null;
  clearedByName: string | null;
  clearReason: string | null;
  isActiveWindow: boolean;
}

export interface StudentStanding {
  openRequestCount: number;
  maxOpenRequests: number;
  activeStrikeCount: number;
  strikeLimit: number;
  suspendedUntil: string | null;
  strikes: StrikeRecord[];
}

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  resourceId: string | null;
  roomName: string | null;
  bookingId: string | null;
  sqlstate: string | null;
  detail: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface ConflictAlternative {
  type: "same_room" | "other_room";
  roomId: string;
  roomName: string;
  startsAt: string;
  endsAt: string;
  label: string;
}

export interface ConflictPayload {
  error: string;
  code:
    | "OVERLAP_CONFLICT"
    | "QUOTA_EXCEEDED"
    | "STRIKE_SUSPENDED"
    | "MAINTENANCE_CONFLICT"
    | "INVALID_TRANSITION"
    | "KEY_CODE_INVALID"
    | "KEY_CODE_LOCKED"
    | "KEY_WINDOW_CLOSED"
    | "ROOM_OFFLINE"
    | "AV_UNAVAILABLE"
    | "IDEMPOTENCY_KEY_REUSED";
  sqlstate?: string;
  alternatives?: ConflictAlternative[];
  displacedBookings?: Array<{
    id: string;
    purpose: string;
    userName: string;
    roomId?: string;
    roomName?: string;
    status?: BookingStatus;
    avNeeded?: boolean;
    startsAt: string;
    endsAt: string;
  }>;
  failedAttempts?: number;
  remainingAttempts?: number;
}

export const DEMO_USERS: Record<UserRole, SessionUser> = {
  student: {
    id: "11111111-1111-4111-8111-111111111101",
    personaKey: "student",
    email: "student@example.org",
    fullName: "Aarav Kulkarni",
    rollNo: "CS23BTECH1101",
    role: "student",
    department: "Computer Science",
  },
  faculty: {
    id: "11111111-1111-4111-8111-111111111102",
    personaKey: "faculty",
    email: "faculty@example.org",
    fullName: "Dr. Kavita Rao",
    rollNo: null,
    role: "faculty",
    department: "Computer Science",
  },
  security: {
    id: "11111111-1111-4111-8111-111111111104",
    personaKey: "security",
    email: "security@example.org",
    fullName: "Security Desk",
    rollNo: null,
    role: "security",
    department: "Campus Security",
  },
  admin: {
    id: "11111111-1111-4111-8111-111111111103",
    personaKey: "admin",
    email: "admin@example.org",
    fullName: "Room Office",
    rollNo: null,
    role: "admin",
    department: "Academic Office",
  },
};

export const DEMO_PERSONAS: Record<DemoPersonaKey, SessionUser> = {
  student: DEMO_USERS.student,
  faculty: DEMO_USERS.faculty,
  faculty2: {
    id: "11111111-1111-4111-8111-111111111105",
    personaKey: "faculty2",
    email: "faculty2@example.org",
    fullName: "Dr. Rohan Menon",
    rollNo: null,
    role: "faculty",
    department: "Electrical Engineering",
  },
  security: DEMO_USERS.security,
  admin: DEMO_USERS.admin,
};
