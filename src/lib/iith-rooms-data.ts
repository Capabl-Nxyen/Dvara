import { istToIso } from "@/lib/time";
import type {
  BookingView,
  CostBreakdown,
  FacultySummary,
  RoomAllocationView,
  RoomRibbonData,
} from "@/lib/types";

export interface OfficialIithRoomMeta {
  id: string;
  slug: string;
  name: string;
  building: "Convention Centre (CCE)" | "Lecture Hall Complex (LHC)";
  buildingSlug: string;
  floorType: string;
  capacity: number;
  hasProjector: boolean;
  status: "free" | "held" | "inuse";
}

export const OFFICIAL_IITH_ROOMS: OfficialIithRoomMeta[] = [
  {
    id: "cce-aud-1",
    slug: "cce-aud-1",
    name: "Auditorium 1",
    building: "Convention Centre (CCE)",
    buildingSlug: "convention-centre-cce",
    floorType: "Ground Floor · Fixed seating",
    capacity: 430,
    hasProjector: true,
    status: "free",
  },
  {
    id: "cce-aud-2",
    slug: "cce-aud-2",
    name: "Auditorium 2",
    building: "Convention Centre (CCE)",
    buildingSlug: "convention-centre-cce",
    floorType: "Ground Floor · Fixed seating",
    capacity: 200,
    hasProjector: true,
    status: "held",
  },
  {
    id: "cce-sem-1",
    slug: "cce-sem-1",
    name: "Seminar Room 1",
    building: "Convention Centre (CCE)",
    buildingSlug: "convention-centre-cce",
    floorType: "Ground Floor · Classroom",
    capacity: 60,
    hasProjector: true,
    status: "free",
  },
  {
    id: "cce-sem-2",
    slug: "cce-sem-2",
    name: "Seminar Room 2",
    building: "Convention Centre (CCE)",
    buildingSlug: "convention-centre-cce",
    floorType: "Ground Floor · Classroom",
    capacity: 100,
    hasProjector: true,
    status: "inuse",
  },
  {
    id: "cce-sem-5",
    slug: "cce-sem-5",
    name: "Seminar Room 5",
    building: "Convention Centre (CCE)",
    buildingSlug: "convention-centre-cce",
    floorType: "First Floor · Classroom",
    capacity: 100,
    hasProjector: true,
    status: "free",
  },
  {
    id: "cce-conf-1",
    slug: "cce-conf-1",
    name: "Conference Room 1",
    building: "Convention Centre (CCE)",
    buildingSlug: "convention-centre-cce",
    floorType: "First Floor · Conference",
    capacity: 30,
    hasProjector: true,
    status: "free",
  },
  {
    id: "lhc-main-aud",
    slug: "lhc-main-aud",
    name: "Main Auditorium",
    building: "Lecture Hall Complex (LHC)",
    buildingSlug: "lecture-hall-complex-lhc",
    floorType: "Main Wing · Tiered Hall",
    capacity: 800,
    hasProjector: true,
    status: "inuse",
  },
  {
    id: "lh-1",
    slug: "lh-1",
    name: "LH-1",
    building: "Lecture Hall Complex (LHC)",
    buildingSlug: "lecture-hall-complex-lhc",
    floorType: "Lecture Hall · Tiered",
    capacity: 120,
    hasProjector: true,
    status: "free",
  },
  {
    id: "lh-2",
    slug: "lh-2",
    name: "LH-2",
    building: "Lecture Hall Complex (LHC)",
    buildingSlug: "lecture-hall-complex-lhc",
    floorType: "Lecture Hall · Tiered",
    capacity: 120,
    hasProjector: true,
    status: "free",
  },
  {
    id: "lh-3",
    slug: "lh-3",
    name: "LH-3",
    building: "Lecture Hall Complex (LHC)",
    buildingSlug: "lecture-hall-complex-lhc",
    floorType: "Lecture Hall · Classroom",
    capacity: 80,
    hasProjector: true,
    status: "held",
  },
];

export const DEMO_FACULTY_LIST: FacultySummary[] = [
  {
    id: "fac-1",
    fullName: "Dr. Kavita Rao",
    email: "faculty@example.org",
    department: "Computer Science & Engg",
  },
  {
    id: "fac-2",
    fullName: "Dr. Rohan Menon",
    email: "faculty2@example.org",
    department: "Design & Humanities",
  },
];

export function buildOfficialRoomRibbons(dateIst: string): RoomRibbonData[] {
  return OFFICIAL_IITH_ROOMS.map((meta, idx) => {
    const allocations: RoomAllocationView[] = [];
    if (idx % 3 === 0) {
      allocations.push({
        id: `alloc-${meta.id}-1`,
        bookingId: `alloc-${meta.id}-1`,
        roomId: meta.id,
        roomName: meta.name,
        startsAt: istToIso(dateIst, "10:00"),
        endsAt: istToIso(dateIst, "12:00"),
        effectiveUntil: istToIso(dateIst, "12:00"),
        status: "confirmed",
        purpose: "Scheduled Department Lecture",
        userId: "academic-office",
        userName: "Academic Office",
        rollNo: null,
        department: "Academics",
        facultyId: "fac-1",
        facultyName: "Dr. Kavita Rao",
        holdExpiresAt: null,
        isOverdue: false,
      });
    }
    if (meta.status === "held") {
      allocations.push({
        id: `alloc-${meta.id}-2`,
        bookingId: `alloc-${meta.id}-2`,
        roomId: meta.id,
        roomName: meta.name,
        startsAt: istToIso(dateIst, "16:00"),
        endsAt: istToIso(dateIst, "18:00"),
        effectiveUntil: istToIso(dateIst, "18:00"),
        status: "held",
        purpose: "Lambda Club Workshop",
        userId: "preview-student",
        userName: "Aarav Kulkarni",
        rollNo: "CS23BTECH1101",
        department: "CSE",
        facultyId: "fac-1",
        facultyName: "Dr. Kavita Rao",
        holdExpiresAt: new Date(Date.now() + 35 * 60_000).toISOString(),
        isOverdue: false,
      });
    }
    if (meta.status === "inuse") {
      allocations.push({
        id: `alloc-${meta.id}-3`,
        bookingId: `alloc-${meta.id}-3`,
        roomId: meta.id,
        roomName: meta.name,
        startsAt: istToIso(dateIst, "14:00"),
        endsAt: istToIso(dateIst, "17:00"),
        effectiveUntil: istToIso(dateIst, "17:00"),
        status: "key_out",
        purpose: "Robotics Society Session",
        userId: "student-council",
        userName: "Student Council",
        rollNo: null,
        department: "Student Gymkhana",
        facultyId: "fac-2",
        facultyName: "Dr. Rohan Menon",
        holdExpiresAt: null,
        isOverdue: false,
      });
    }
    if (idx === 4) {
      allocations.push({
        id: `alloc-${meta.id}-m`,
        bookingId: `alloc-${meta.id}-m`,
        roomId: meta.id,
        roomName: meta.name,
        startsAt: istToIso(dateIst, "20:00"),
        endsAt: istToIso(dateIst, "22:00"),
        effectiveUntil: istToIso(dateIst, "22:00"),
        status: "maintenance",
        purpose: "AV Projector Calibration",
        userId: "estate-office",
        userName: "Estate Office",
        rollNo: null,
        department: "Estate",
        facultyId: null,
        facultyName: null,
        holdExpiresAt: null,
        isOverdue: false,
      });
    }

    return {
      room: {
        id: meta.id,
        slug: meta.slug,
        name: meta.name,
        locationLabel: `${meta.building} · ${meta.floorType}`,
        capacity: meta.capacity,
        hasProjector: meta.hasProjector,
        bufferMinutes: 15,
        isOperational: true,
        statusNote: null,
      },
      allocations,
      nextFreeHour: {
        startsAt: istToIso(dateIst, "18:00"),
        endsAt: istToIso(dateIst, "19:00"),
        label: "6:00 pm – 7:00 pm",
      },
      freeRanges: [
        {
          startsAt: istToIso(dateIst, "14:00"),
          endsAt: istToIso(dateIst, "16:00"),
          label: "2:00 pm – 4:00 pm",
        },
        {
          startsAt: istToIso(dateIst, "18:00"),
          endsAt: istToIso(dateIst, "20:00"),
          label: "6:00 pm – 8:00 pm",
        },
        {
          startsAt: istToIso(dateIst, "20:00"),
          endsAt: istToIso(dateIst, "21:30"),
          label: "8:00 pm – 9:30 pm",
        },
      ],
    };
  });
}

export function buildDemoCost(needsAv: boolean): CostBreakdown {
  return {
    isWeekend: false,
    billableDays: 0,
    afterFiveHours: 1,
    attenderCharge: 217,
    avCharge: needsAv ? 317 : 0,
    totalInr: needsAv ? 534 : 217,
    summary: needsAv ? "After 5 pm attender + AV estimate" : "After 5 pm attender estimate",
  };
}

const DEMO_BOOKINGS_KEY = "dvara_demo_bookings";

export function getSeededDemoBookings(dateIst: string): BookingView[] {
  const now = Date.now();
  return [
    {
      id: "demo-booking-approved-1",
      roomId: "lh-1",
      roomName: "LH-1",
      roomLocation: "Lecture Hall Complex (LHC)",
      roomCapacity: 120,
      roomHasProjector: true,
      userId: "preview-student",
      userName: "Aarav Kulkarni",
      userEmail: "student@example.org",
      rollNo: "CS23BTECH1101",
      department: "CSE",
      facultyId: "fac-1",
      facultyName: "Dr. Kavita Rao",
      facultyEmail: "faculty@example.org",
      startsAt: new Date(now + 10 * 60_000).toISOString(),
      endsAt: new Date(now + 130 * 60_000).toISOString(),
      avNeeded: true,
      costEstimateInr: 534,
      costBreakdown: buildDemoCost(true),
      status: "confirmed",
      holdExpiresAt: new Date(now + 30 * 60_000).toISOString(),
      purpose: "Lambda Hackathon UI/UX Sync",
      decisionReason: null,
      decidedAt: new Date(now - 10 * 60_000).toISOString(),
      nudgeCount: 0,
      lastNudgedAt: null,
      keyCode: "482910",
      keyValidFrom: new Date(now - 5 * 60_000).toISOString(),
      keyValidUntil: new Date(now + 18 * 60_000).toISOString(),
      keyFailedAttempts: 0,
      keyLocked: false,
      keyIssuedAt: null,
      keyReturnedAt: null,
      roomCondition: null,
      conditionNote: null,
      isOverdue: false,
      overdueWarning: null,
      createdAt: new Date(now - 20 * 60_000).toISOString(),
      updatedAt: new Date(now - 10 * 60_000).toISOString(),
    },
    {
      id: "demo-booking-held-2",
      roomId: "cce-sem-1",
      roomName: "Seminar Room 1",
      roomLocation: "Convention Centre (CCE)",
      roomCapacity: 60,
      roomHasProjector: true,
      userId: "preview-student",
      userName: "Aarav Kulkarni",
      userEmail: "student@example.org",
      rollNo: "CS23BTECH1101",
      department: "CSE",
      facultyId: "fac-2",
      facultyName: "Dr. Rohan Menon",
      facultyEmail: "faculty2@example.org",
      startsAt: istToIso(dateIst, "18:00"),
      endsAt: istToIso(dateIst, "20:00"),
      avNeeded: true,
      costEstimateInr: 534,
      costBreakdown: buildDemoCost(true),
      status: "held",
      holdExpiresAt: new Date(Date.now() + 42 * 60_000).toISOString(),
      purpose: "Design Club Portfolio Review",
      decisionReason: null,
      decidedAt: null,
      nudgeCount: 0,
      lastNudgedAt: null,
      keyCode: null,
      keyValidFrom: null,
      keyValidUntil: null,
      keyFailedAttempts: 0,
      keyLocked: false,
      keyIssuedAt: null,
      keyReturnedAt: null,
      roomCondition: null,
      conditionNote: null,
      isOverdue: false,
      overdueWarning: null,
      createdAt: new Date(now - 8 * 60_000).toISOString(),
      updatedAt: new Date(now - 8 * 60_000).toISOString(),
    },
  ];
}

export function loadLocalDemoBookings(dateIst: string): BookingView[] {
  try {
    const raw = localStorage.getItem(DEMO_BOOKINGS_KEY);
    if (!raw) {
      const seeded = getSeededDemoBookings(dateIst);
      localStorage.setItem(DEMO_BOOKINGS_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : getSeededDemoBookings(dateIst);
  } catch {
    return getSeededDemoBookings(dateIst);
  }
}

export function saveLocalDemoBooking(booking: BookingView, dateIst: string) {
  try {
    const current = loadLocalDemoBookings(dateIst);
    localStorage.setItem(DEMO_BOOKINGS_KEY, JSON.stringify([booking, ...current]));
  } catch {
    // ignore
  }
}
