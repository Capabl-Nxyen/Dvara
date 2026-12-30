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
    description: "Main Seminar Hall (Block A, Second Floor) and academic block landmarks.",
    rooms: [
      {
        id: "seminar-hall",
        code: "Seminar Hall",
        name: "Seminar Hall",
        capacity: 200,
        hasProjector: true,
        status: "free",
        hourlyRibbon: makeRibbon([]),
        nextLabel: "View live availability",
      },
    ],
  },
  {
    slug: "library-knowledge-resource-center",
    name: "Library (Knowledge Resource Center)",
    zone: "Academic Core",
    num: 5,
    status: "landmark",
    description: "Knowledge Resource Center campus landmark (managed outside Dvara's 7-room register).",
    rooms: [],
  },
  {
    slug: "sports-complex",
    name: "Sports Complex",
    zone: "Sports & Culture",
    num: 15,
    status: "landmark",
    description: "Sports Complex campus landmark (managed outside Dvara's 7-room register).",
    rooms: [],
  },
  {
    slug: "oat-open-air-theatre",
    name: "OAT — Open Air Theatre",
    zone: "Sports & Culture",
    num: 14,
    status: "landmark",
    description: "Open Air Theatre campus landmark (managed outside Dvara's 7-room register).",
    rooms: [],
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
  { num: 5, name: "Library (KRC)", slug: "library-knowledge-resource-center", zone: "Academic Core", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 6, name: "Lecture Hall Complex (LHC)", slug: "lecture-hall-complex-lhc", zone: "Academic Core", status: "free", freeCount: 6, totalCount: 6 },
  { num: 7, name: "Academic Blocks", slug: "academic-blocks", zone: "Academic Core", status: "free", freeCount: 1, totalCount: 1 },
  { num: 8, name: "Hostel Circle", slug: "hostel-circle", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 9, name: "New Mess", slug: "new-mess", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 10, name: "New Hostels", slug: "new-hostels", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 11, name: "Old Mess", slug: "old-mess", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 12, name: "Old Hostels", slug: "old-hostels", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 13, name: "Canteen", slug: "canteen", zone: "Hostels & Dining", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 14, name: "OAT — Open Air Theatre", slug: "oat-open-air-theatre", zone: "Sports & Culture", status: "landmark", freeCount: 0, totalCount: 0 },
  { num: 15, name: "Sports Complex", slug: "sports-complex", zone: "Sports & Culture", status: "landmark", freeCount: 0, totalCount: 0 },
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
    zone: "Campus Landmark",
    num: null,
    status: "landmark",
    description: "No rooms from this location are currently in Dvara's 7-room register (LH-1–LH-6, Seminar Hall).",
    rooms: [],
  };
}
