export type PlaceRoomStatus = "free" | "held" | "inuse" | "landmark";

export interface PlaceRoom {
  id: string;
  code: string;
  name: string;
  capacity: number;
  hasProjector: boolean;
  status: PlaceRoomStatus;
  /** 24-hour slot blocks (0..23): 'free' | 'held' | 'inuse' */
  hourlyRibbon: PlaceRoomStatus[];
  nextLabel: string;
}

export interface CampusPlace {
  slug: string;
  name: string;
  zone: string;
  num: number | null;
  status: PlaceRoomStatus;
  description: string;
  rooms: PlaceRoom[];
}

export function slugifyPlace(name: string): string {
  return name
    .toLowerCase()
    .replace(/[—–]/g, "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function makeRibbon(pattern: Array<[number, number, PlaceRoomStatus]>): PlaceRoomStatus[] {
  const arr: PlaceRoomStatus[] = Array.from({ length: 24 }, () => "free");
  for (const [start, end, st] of pattern) {
    for (let h = Math.max(0, start); h < Math.min(24, end); h++) {
      arr[h] = st;
    }
  }
  return arr;
}

export const CAMPUS_PLACES: CampusPlace[] = [
  {
    slug: "lecture-hall-complex-lhc",
    name: "Lecture Hall Complex (LHC)",
    zone: "Academic Core",
    num: 6,
    status: "free",
    description: "Main tiered lecture halls and seminar theatres with AV projection.",
    rooms: [
      {
        id: "lh-1",
        code: "LH-1",
        name: "Lecture Hall 1",
        capacity: 120,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([
          [9, 11, "inuse"],
          [14, 16, "held"],
        ]),
        nextLabel: "Free until 2:00 pm",
      },
      {
        id: "lh-2",
        code: "LH-2",
        name: "Lecture Hall 2",
        capacity: 120,
        hasProjector: true,
        status: "inuse",
        hourlyRibbon: makeRibbon([
          [10, 13, "inuse"],
          [15, 18, "inuse"],
        ]),
        nextLabel: "In use until 6:00 pm",
      },
      {
        id: "lh-3",
        code: "LH-3",
        name: "Lecture Hall 3",
        capacity: 60,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([[17, 19, "held"]]),
        nextLabel: "Free until 5:00 pm",
      },
      {
        id: "lh-4",
        code: "LH-4",
        name: "Lecture Hall 4",
        capacity: 60,
        hasProjector: false,
        status: "held",
        hourlyRibbon: makeRibbon([[14, 17, "held"]]),
        nextLabel: "Held for faculty approval",
      },
      {
        id: "lh-5",
        code: "LH-5",
        name: "Lecture Hall 5",
        capacity: 40,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([[18, 20, "inuse"]]),
        nextLabel: "Free until 6:00 pm",
      },
      {
        id: "lh-6",
        code: "LH-6",
        name: "Lecture Hall 6",
        capacity: 40,
        hasProjector: false,
        status: "free",
        hourlyRibbon: makeRibbon([[11, 13, "inuse"]]),
        nextLabel: "Free all afternoon",
      },
    ],
  },
  {
    slug: "academic-blocks",
    name: "Academic Blocks",
    zone: "Academic Core",
    num: 7,
    status: "free",
    description: "Departmental classrooms, studios, and seminar rooms across Blocks A, B, and C.",
    rooms: [
      {
        id: "a-104",
        code: "A-104",
        name: "Academic Block A — 104",
        capacity: 60,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([[10, 12, "inuse"]]),
        nextLabel: "Free now",
      },
      {
        id: "a-202",
        code: "A-202",
        name: "Academic Block A — 202",
        capacity: 40,
        hasProjector: true,
        status: "held",
        hourlyRibbon: makeRibbon([[15, 17, "held"]]),
        nextLabel: "Held 3:00–5:00 pm",
      },
      {
        id: "b-108",
        code: "B-108",
        name: "Academic Block B — 108",
        capacity: 80,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([[18, 21, "inuse"]]),
        nextLabel: "Free until 6:00 pm",
      },
      {
        id: "c-301",
        code: "C-301",
        name: "Academic Block C — 301",
        capacity: 45,
        hasProjector: false,
        status: "inuse",
        hourlyRibbon: makeRibbon([[14, 17, "inuse"]]),
        nextLabel: "In use until 5:00 pm",
      },
    ],
  },
  {
    slug: "library-knowledge-resource-center",
    name: "Library (Knowledge Resource Center)",
    zone: "Academic Core",
    num: 5,
    status: "held",
    description: "Knowledge Resource Center discussion pods and seminar hall.",
    rooms: [
      {
        id: "krc-sem",
        code: "KRC-1",
        name: "KRC Seminar Hall",
        capacity: 90,
        hasProjector: true,
        status: "held",
        hourlyRibbon: makeRibbon([[15, 18, "held"]]),
        nextLabel: "Held pending faculty sign-off",
      },
      {
        id: "krc-pod-a",
        code: "POD-A",
        name: "Group Study Pod A",
        capacity: 16,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([[19, 21, "inuse"]]),
        nextLabel: "Free until 7:00 pm",
      },
    ],
  },
  {
    slug: "sports-complex",
    name: "Sports Complex",
    zone: "Sports & Culture",
    num: 15,
    status: "free",
    description: "Indoor stadium courts, athletics track, and multipurpose activity rooms.",
    rooms: [
      {
        id: "sc-indoor",
        code: "SC-1",
        name: "Indoor Multipurpose Hall",
        capacity: 200,
        hasProjector: false,
        status: "free",
        hourlyRibbon: makeRibbon([[17, 20, "inuse"]]),
        nextLabel: "Free until 5:00 pm",
      },
      {
        id: "sc-conf",
        code: "SC-2",
        name: "Sports Briefing Room",
        capacity: 30,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([]),
        nextLabel: "Free all day",
      },
    ],
  },
  {
    slug: "oat-open-air-theatre",
    name: "OAT — Open Air Theatre",
    zone: "Sports & Culture",
    num: 14,
    status: "held",
    description: "Amphitheatre stage and green-room bay for cultural and club events.",
    rooms: [
      {
        id: "oat-stage",
        code: "OAT-1",
        name: "OAT Main Stage & Console",
        capacity: 500,
        hasProjector: true,
        status: "held",
        hourlyRibbon: makeRibbon([[18, 22, "held"]]),
        nextLabel: "Held for evening rehearsal",
      },
    ],
  },
  {
    slug: "new-mess",
    name: "New Mess",
    zone: "Hostels & Dining",
    num: 9,
    status: "landmark",
    description: "Student dining hall and campus landmark.",
    rooms: [],
  },
];

export interface GeoFeedBlock {
  num: number;
  name: string;
  slug: string;
  zone: string;
  status: PlaceRoomStatus;
  freeCount: number;
  totalCount: number;
}

export const CAMPUS_GEO_FEED: GeoFeedBlock[] = [
  { num: 1, name: "Main Gate", slug: "main-gate", zone: "Services & Gates", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 2, name: "Visitors Parking", slug: "visitors-parking", zone: "Services & Gates", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 3, name: "Isthara Circle", slug: "isthara-circle", zone: "Services & Gates", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 4, name: "IITH Hospital", slug: "iith-hospital", zone: "Services & Gates", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 5, name: "Library (KRC)", slug: "library-knowledge-resource-center", zone: "Academic Core", status: "held", freeCount: 1, totalCount: 2 },
  { num: 6, name: "Lecture Hall Complex (LHC)", slug: "lecture-hall-complex-lhc", zone: "Academic Core", status: "free", freeCount: 4, totalCount: 6 },
  { num: 7, name: "Academic Blocks", slug: "academic-blocks", zone: "Academic Core", status: "free", freeCount: 2, totalCount: 4 },
  { num: 8, name: "Hostel Circle", slug: "hostel-circle", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 9, name: "New Mess", slug: "new-mess", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 10, name: "New Hostels", slug: "new-hostels", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 11, name: "Old Mess", slug: "old-mess", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 12, name: "Old Hostels", slug: "old-hostels", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 13, name: "Canteen", slug: "canteen", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 14, name: "OAT — Open Air Theatre", slug: "oat-open-air-theatre", zone: "Sports & Culture", status: "held", freeCount: 0, totalCount: 1 },
  { num: 15, name: "Sports Complex", slug: "sports-complex", zone: "Sports & Culture", status: "free", freeCount: 2, totalCount: 2 },
];

export function getPlaceBySlug(slug: string): CampusPlace | undefined {
  return CAMPUS_PLACES.find((p) => p.slug === slug);
}

export function buildFallbackPlace(slug: string): CampusPlace {
  const title = slug
    .split("-")
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
  return {
    slug,
    name: title || "Campus Building",
    zone: "Campus Facility",
    num: null,
    status: "free",
    description: "Campus facility rooms and shared spaces managed through Dvara.",
    rooms: [
      {
        id: `${slug}-101`,
        code: "RM-101",
        name: `${title} — Room 101`,
        capacity: 50,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([[17, 19, "held"]]),
        nextLabel: "Free until 5:00 pm",
      },
      {
        id: `${slug}-102`,
        code: "RM-102",
        name: `${title} — Seminar Room`,
        capacity: 30,
        hasProjector: true,
        status: "held",
        hourlyRibbon: makeRibbon([[15, 17, "held"]]),
        nextLabel: "Held 3:00–5:00 pm",
      },
    ],
  };
}
