"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  buildDemoCost,
  buildOfficialRoomRibbons,
  DEMO_FACULTY_LIST,
  OFFICIAL_IITH_ROOMS,
  saveLocalDemoBooking,
} from "@/lib/iith-rooms-data";
import {
  formatIstDayShort,
  formatIstTime12,
  getIstDateRange,
  istToIso,
  minutesFromGridStart,
  todayIstDate,
} from "@/lib/time";
import type { BookingView, FacultySummary, FreeSlot, RoomRibbonData } from "@/lib/types";
import { useSession } from "./AppShell";
import { PortalMiniMap3D } from "./PortalMiniMap3D";

const RIBBON_MINUTES = (22 - 8) * 60;
const HOUR_MARKS = [
  { h: 8, label: "8" },
  { h: 10, label: "10" },
  { h: 12, label: "12" },
  { h: 14, label: "2" },
  { h: 16, label: "4" },
  { h: 18, label: "6" },
  { h: 20, label: "8" },
  { h: 22, label: "10" },
];

export function RoomsRegister({ initialDateIst }: { initialDateIst: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const preselectRoom = searchParams.get("room");

  const { user, notify, refreshKey, bumpRefresh } = useSession();
  const [dateIst, setDateIst] = useState(initialDateIst);
  const [roomsData, setRoomsData] = useState<RoomRibbonData[]>(() =>
    buildOfficialRoomRibbons(initialDateIst)
  );
  const [faculty, setFaculty] = useState<FacultySummary[]>(DEMO_FACULTY_LIST);
  const [loading, setLoading] = useState(false);

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<FreeSlot | null>(null);
  const [buildingFilter, setBuildingFilter] = useState<string | null>(null);

  // Filter chips
  const [minSeats, setMinSeats] = useState<0 | 40 | 60 | 120>(0);
  const [needProjector, setNeedProjector] = useState(false);
  const [timeFilter, setTimeFilter] = useState<"any" | "18:00" | "20:00">("any");

  // Booking drawer state
  const [purpose, setPurpose] = useState("");
  const [facultyId, setFacultyId] = useState(DEMO_FACULTY_LIST[0].id);
  const [needsAv, setNeedsAv] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const dates = getIstDateRange(todayIstDate(), 7);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/rooms?date=${dateIst}`);
      if (!res.ok) {
        setRoomsData(buildOfficialRoomRibbons(dateIst));
        setFaculty(DEMO_FACULTY_LIST);
        return;
      }
      const data = await res.json();
      const list: RoomRibbonData[] = Array.isArray(data.rooms) && data.rooms.length > 0
        ? data.rooms
        : buildOfficialRoomRibbons(dateIst);
      setRoomsData(list);
      setFaculty(
        Array.isArray(data.faculty) && data.faculty.length > 0
          ? data.faculty
          : DEMO_FACULTY_LIST
      );
    } catch {
      setRoomsData(buildOfficialRoomRibbons(dateIst));
      setFaculty(DEMO_FACULTY_LIST);
    } finally {
      setLoading(false);
    }
  }, [dateIst]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms, refreshKey]);

  useEffect(() => {
    if (!preselectRoom || roomsData.length === 0) return;
    const match = roomsData.find(
      (d) =>
        d.room.id.toLowerCase() === preselectRoom.toLowerCase() ||
        d.room.slug.toLowerCase() === preselectRoom.toLowerCase() ||
        d.room.name.toLowerCase() === preselectRoom.toLowerCase()
    );
    if (match) {
      setSelectedRoomId(match.room.id);
      setSelectedSlot(match.nextFreeHour ?? match.freeRanges[0] ?? null);
    }
  }, [preselectRoom, roomsData]);

  const matchesNeed = useCallback(
    (entry: RoomRibbonData): boolean => {
      if (minSeats > 0 && entry.room.capacity < minSeats) return false;
      if (needProjector && !entry.room.hasProjector) return false;
      if (buildingFilter) {
        const meta = OFFICIAL_IITH_ROOMS.find((m) => m.id === entry.room.id);
        if (meta && meta.buildingSlug !== buildingFilter) return false;
      }
      if (timeFilter !== "any") {
        const startMs = new Date(istToIso(dateIst, timeFilter)).getTime();
        const endMs = startMs + 3_600_000;
        const busy = entry.allocations.some(
          (a) => startMs < new Date(a.effectiveUntil).getTime() && endMs > new Date(a.startsAt).getTime()
        );
        if (busy) return false;
      }
      return true;
    },
    [minSeats, needProjector, buildingFilter, timeFilter, dateIst]
  );

  const visibleRooms = useMemo(
    () => roomsData.filter(matchesNeed),
    [roomsData, matchesNeed]
  );

  const groupedRooms = useMemo(() => {
    const groups = new Map<string, RoomRibbonData[]>();
    visibleRooms.forEach((entry) => {
      const meta = OFFICIAL_IITH_ROOMS.find((m) => m.id === entry.room.id);
      const buildingName = meta?.building ?? entry.room.locationLabel ?? "Campus Rooms";
      const arr = groups.get(buildingName) ?? [];
      arr.push(entry);
      groups.set(buildingName, arr);
    });
    return Array.from(groups.entries());
  }, [visibleRooms]);

  const selectedEntry = roomsData.find((d) => d.room.id === selectedRoomId) ?? null;
  const selectedMeta = OFFICIAL_IITH_ROOMS.find((m) => m.id === selectedRoomId) ?? null;

  const focusBuildingSlug = selectedMeta?.buildingSlug ?? buildingFilter ?? null;

  const handleSelectRoom = (entry: RoomRibbonData, slot?: FreeSlot | null) => {
    setSelectedRoomId(entry.room.id);
    setSelectedSlot(slot ?? entry.nextFreeHour ?? entry.freeRanges[0] ?? null);
    setNeedsAv(entry.room.hasProjector);
  };

  const handleMiniMapSelect = (slug: string) => {
    setBuildingFilter(slug);
    const match = roomsData.find((d) => {
      const meta = OFFICIAL_IITH_ROOMS.find((m) => m.id === d.room.id);
      return meta?.buildingSlug === slug;
    });
    if (match) {
      handleSelectRoom(match);
    }
  };

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEntry || !selectedSlot) return;
    if (!purpose.trim()) {
      notify("Enter a club or event purpose.", "alert");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: selectedEntry.room.id,
          facultyId,
          purpose: purpose.trim(),
          rollNo: user?.rollNo ?? "CS23BTECH1101",
          department: user?.department ?? "Computer Science",
          avNeeded: needsAv,
          startsAt: selectedSlot.startsAt,
          endsAt: selectedSlot.endsAt,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        notify("Room request placed on hold for faculty approval.");
        bumpRefresh();
        router.push(`/bookings?focus=${data.booking?.id ?? ""}`);
        return;
      }

      // Offline / No-DB fallback: persist demo booking locally so full flow works seamlessly
      const fac = faculty.find((f) => f.id === facultyId) ?? faculty[0];
      const newId = `demo-${Date.now()}`;
      const newBooking: BookingView = {
        id: newId,
        roomId: selectedEntry.room.id,
        roomName: selectedEntry.room.name,
        roomLocation: selectedMeta?.building ?? selectedEntry.room.locationLabel,
        roomCapacity: selectedEntry.room.capacity,
        roomHasProjector: selectedEntry.room.hasProjector,
        userId: user?.id ?? "preview-student",
        userName: user?.fullName ?? "Aarav Kulkarni",
        userEmail: user?.email ?? "student@example.org",
        rollNo: user?.rollNo ?? "CS23BTECH1101",
        department: user?.department ?? "CSE",
        facultyId: fac.id,
        facultyName: fac.fullName,
        facultyEmail: fac.email,
        startsAt: selectedSlot.startsAt,
        endsAt: selectedSlot.endsAt,
        avNeeded: needsAv,
        costEstimateInr: needsAv ? 534 : 217,
        costBreakdown: buildDemoCost(needsAv),
        status: "held",
        holdExpiresAt: new Date(Date.now() + 45 * 60_000).toISOString(),
        purpose: purpose.trim(),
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
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      saveLocalDemoBooking(newBooking, dateIst);
      notify(`Slot held for ${selectedEntry.room.name} — awaiting ${fac.fullName}`);
      bumpRefresh();
      router.push(`/bookings?focus=${newId}`);
    } finally {
      setSubmitting(false);
    }
  };

  const isFacultyView = user?.role === "faculty";

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
            IIT Hyderabad · {isFacultyView ? "Room Schedule" : "Room Register"}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B] mt-0.5">
            {isFacultyView ? "Campus Room Occupancy" : "Book a Campus Room"}
          </h1>
          <p className="text-[14px] text-[#475569] mt-0.5">
            {isFacultyView
              ? "View live room occupancy across IITH blocks"
              : "Pick a date and click any room or free time slot to hold it for faculty approval."}
          </p>
        </div>

        {/* Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[12px] font-medium text-[#475569] bg-white border border-[#E2E8F0] rounded-lg px-3.5 py-2">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs border border-[#CBD5E1] bg-white" /> Free
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs pattern-pending border border-[#D97706]/40" /> Pending
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#0B132B]" /> Booked
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#CBD5E1]" /> Blocked
          </span>
        </div>
      </div>

      {/* Date Cards (7 Days — horizontal swipe on mobile, 7-col grid on sm+) */}
      <div className="flex overflow-x-auto sm:grid sm:grid-cols-7 gap-2 pb-1 no-scrollbar">
        {dates.map((d) => {
          const active = d === dateIst;
          const label = formatIstDayShort(d);
          return (
            <button
              key={d}
              type="button"
              onClick={() => setDateIst(d)}
              className={`min-w-[76px] shrink-0 py-2.5 px-3 rounded-lg border text-left transition cursor-pointer ${
                active
                  ? "bg-[#0B132B] text-white border-[#0B132B]"
                  : "bg-white text-[#0B132B] border-[#E2E8F0] hover:border-[#0B132B]"
              }`}
            >
              <span className={`block text-[11px] uppercase font-bold ${active ? "text-white/75" : "text-[#475569]"}`}>
                {label.weekday}
              </span>
              <span className="block text-[17px] font-bold tabular mt-0.5">{label.dayNum}</span>
            </button>
          );
        })}
      </div>

      {/* Filter Pills (horizontal swipe on mobile) */}
      <div className="flex overflow-x-auto sm:flex-wrap items-center gap-2 pb-1 no-scrollbar">
        {([0, 40, 60, 120] as const).map((seats) => (
          <button
            key={seats}
            type="button"
            onClick={() => setMinSeats(seats)}
            className={`shrink-0 min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-bold border transition cursor-pointer ${
              minSeats === seats
                ? "bg-[#0B132B] text-white border-[#0B132B]"
                : "bg-white text-[#0B132B] border-[#E2E8F0] hover:border-[#0B132B]"
            }`}
          >
            {seats === 0 ? "Any seats" : `${seats}+`}
          </button>
        ))}

        <button
          type="button"
          onClick={() => setNeedProjector((p) => !p)}
          className={`shrink-0 min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-bold border transition cursor-pointer ${
            needProjector
              ? "bg-[#0B132B] text-white border-[#0B132B]"
              : "bg-white text-[#0B132B] border-[#E2E8F0] hover:border-[#0B132B]"
          }`}
        >
          Projector
        </button>

        <span className="h-5 w-px bg-[#E2E8F0] mx-1 shrink-0" />

        {(
          [
            { key: "any", label: "Any time" },
            { key: "18:00", label: "Free 6 pm" },
            { key: "20:00", label: "Free 8 pm" },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTimeFilter(t.key)}
            className={`shrink-0 min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-bold border transition cursor-pointer ${
              timeFilter === t.key
                ? "bg-[#E84A27] text-white border-[#E84A27]"
                : "bg-white text-[#0B132B] border-[#E2E8F0] hover:border-[#0B132B]"
            }`}
          >
            {t.label}
          </button>
        ))}

        {buildingFilter && (
          <button
            type="button"
            onClick={() => setBuildingFilter(null)}
            className="shrink-0 min-h-[38px] px-3 py-1.5 rounded-full text-[12px] font-bold bg-[#FFF1EE] text-[#E84A27] border border-[#E84A27]/30 cursor-pointer"
          >
            Clear building filter &times;
          </button>
        )}
      </div>

      {/* Main 2-Column Split Grid: Left (lg:col-span-7) + Sticky Right (lg:col-span-5) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Grouped Official IITH Rooms */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
          {loading ? (
            <div className="space-y-3">
              <div className="skeleton h-28 w-full" />
              <div className="skeleton h-28 w-full" />
            </div>
          ) : groupedRooms.length === 0 ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-8 text-center">
              <p className="text-[15px] font-bold text-[#0B132B]">No rooms match your filters.</p>
              <button
                type="button"
                onClick={() => {
                  setMinSeats(0);
                  setNeedProjector(false);
                  setTimeFilter("any");
                  setBuildingFilter(null);
                }}
                className="mt-3 px-4 py-2 rounded-md bg-[#0B132B] text-white text-[13px] font-bold cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            groupedRooms.map(([buildingName, entries]) => (
              <section key={buildingName} className="space-y-3">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                  <h2 className="text-[16px] font-bold text-[#0B132B]">{buildingName}</h2>
                  <span className="font-mono text-[11px] font-bold text-[#475569]">
                    {entries.length} {entries.length === 1 ? "ROOM" : "ROOMS"}
                  </span>
                </div>

                <div className="space-y-3">
                  {entries.map((entry) => {
                    const isSelected = entry.room.id === selectedRoomId;
                    const meta = OFFICIAL_IITH_ROOMS.find((m) => m.id === entry.room.id);
                    return (
                      <div
                        key={entry.room.id}
                        onClick={() => handleSelectRoom(entry)}
                        className={`bg-white rounded-xl border p-4 transition cursor-pointer ${
                          isSelected
                            ? "border-2 border-[#E84A27] shadow-sm"
                            : "border-[#E2E8F0] hover:border-[#0B132B]"
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <h3 className="text-[16px] font-bold text-[#0B132B]">
                                {entry.room.name}
                              </h3>
                              {entry.room.hasProjector && (
                                <span className="px-2 py-0.5 rounded bg-[#F1F5F9] text-[#475569] text-[10.5px] font-bold">
                                  Projector
                                </span>
                              )}
                            </div>
                            <p className="text-[12.5px] text-[#475569] mt-0.5">
                              {entry.room.capacity} seats
                              {meta?.floorType ? ` · ${meta.floorType}` : ""}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {entry.freeRanges.slice(0, 2).map((slot: FreeSlot) => (
                              <button
                                key={slot.startsAt}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectRoom(entry, slot);
                                }}
                                className="px-2.5 py-1 rounded-md border border-[#059669]/30 bg-[#ECFDF5] hover:bg-[#059669] hover:text-white text-[#059669] text-[11px] font-bold transition cursor-pointer"
                              >
                                {slot.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* Hourly Timeline Strip (8 am - 10 pm) */}
                        <div className="mt-3.5">
                          <div className="relative h-6 rounded border border-[#CBD5E1] bg-white overflow-hidden">
                            {entry.allocations.map((alloc) => {
                              const startMin = Math.max(0, minutesFromGridStart(alloc.startsAt, dateIst));
                              const endMin = Math.min(
                                RIBBON_MINUTES,
                                minutesFromGridStart(alloc.effectiveUntil, dateIst)
                              );
                              const widthPct = ((endMin - startMin) / RIBBON_MINUTES) * 100;
                              const leftPct = (startMin / RIBBON_MINUTES) * 100;
                              if (widthPct <= 0) return null;

                              const cls =
                                alloc.status === "held"
                                  ? "pattern-pending border-x border-[#D97706]/50"
                                  : alloc.status === "maintenance"
                                    ? "bg-[#CBD5E1]"
                                    : "bg-[#0B132B]";

                              return (
                                <div
                                  key={alloc.id}
                                  title={`${alloc.status.toUpperCase()}: ${alloc.purpose}`}
                                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                  className={`absolute top-0 bottom-0 ${cls}`}
                                />
                              );
                            })}
                          </div>
                          <div className="flex justify-between text-[10px] font-mono text-[#64748B] mt-1">
                            {HOUR_MARKS.map((m) => (
                              <span key={m.h}>{m.label}</span>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Right Panel: Sticky Interactive 3D Campus Mini-Map + Request Booking Drawer */}
        <div
          className={`lg:col-span-5 lg:sticky lg:top-6 lg:h-[calc(100vh-3rem)] flex flex-col gap-4 lg:overflow-y-auto pr-0.5 ${
            selectedEntry ? "order-first lg:order-last" : ""
          }`}
        >
          <PortalMiniMap3D
            focusBuildingSlug={focusBuildingSlug}
            onSelectBuilding={handleMiniMapSelect}
            heightClass="h-[220px] sm:h-[280px] lg:h-[320px] shrink-0"
          />

          {!selectedEntry ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 text-center">
              <p className="text-[14px] font-bold text-[#0B132B]">
                Select a room or click a building pin above
              </p>
              <p className="text-[12.5px] text-[#475569] mt-1">
                {isFacultyView
                  ? "Clicking any room row or 3D building pin zooms the map to inspect room occupancy."
                  : "Clicking any room row, free-time chip, or 3D building pin zooms the map and opens the booking drawer."}
              </p>
            </div>
          ) : isFacultyView ? (
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                <div>
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#475569]">
                    {selectedMeta?.building ?? selectedEntry.room.locationLabel}
                  </span>
                  <h2 className="text-xl font-bold text-[#0B132B]">{selectedEntry.room.name}</h2>
                  <p className="text-[12.5px] text-[#475569]">
                    {selectedEntry.room.capacity} seats · {selectedMeta?.floorType ?? selectedEntry.room.locationLabel}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#059669] text-[11px] font-bold shrink-0">
                  OCCUPANCY VIEW
                </span>
              </div>

              <div className="space-y-2 text-[13px]">
                <p className="font-bold text-[#0B132B]">
                  Today&rsquo;s Schedule ({formatIstDayShort(dateIst).weekday} {formatIstDayShort(dateIst).dayNum})
                </p>
                {selectedEntry.allocations.length === 0 ? (
                  <p className="text-[#475569]">No scheduled bookings for this room today.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {selectedEntry.allocations.map((a) => (
                      <li
                        key={a.id}
                        className="px-3 py-2 rounded-lg border border-[#E2E8F0] bg-[#FAFAFA] flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-[#0B132B] truncate">{a.purpose}</span>
                        <span className="font-mono text-[11px] text-[#475569] shrink-0">
                          {formatIstTime12(a.startsAt)}–{formatIstTime12(a.effectiveUntil)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <Link
                href="/requests"
                className="w-full min-h-[42px] px-4 py-2 rounded-lg bg-[#0B132B] hover:bg-[#1E293B] text-white text-[13.5px] font-bold inline-flex items-center justify-center transition-colors"
              >
                Go to Pending Approvals &rarr;
              </Link>
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSubmitRequest(e)}
              className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                <div>
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-[#475569]">
                    {selectedMeta?.building ?? selectedEntry.room.locationLabel}
                  </span>
                  <h2 className="text-xl font-bold text-[#0B132B]">{selectedEntry.room.name}</h2>
                  <p className="text-[12.5px] text-[#475569]">
                    {selectedEntry.room.capacity} seats · {selectedMeta?.floorType ?? selectedEntry.room.locationLabel}
                  </p>
                </div>

                <span className="px-2.5 py-1 rounded-full bg-[#ECFDF5] text-[#059669] text-[11px] font-bold shrink-0">
                  FREE
                </span>
              </div>

              <div className="flex items-center justify-between text-[12.5px]">
                <span className="font-mono text-[11px] text-[#D97706] font-bold">
                  Approval hold: 45 min SLA
                </span>
              </div>

              {/* Time Slot */}
              <div>
                <label className="block text-[11.5px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Date &amp; Time Slot ({formatIstDayShort(dateIst).weekday} {formatIstDayShort(dateIst).dayNum})
                </label>
                <div className="grid grid-cols-1 gap-1.5">
                  {selectedEntry.freeRanges.map((slot: FreeSlot) => {
                    const active = selectedSlot?.startsAt === slot.startsAt;
                    return (
                      <button
                        key={slot.startsAt}
                        type="button"
                        onClick={() => setSelectedSlot(slot)}
                        className={`px-3 py-2 rounded-lg border text-left text-[13px] font-semibold flex items-center justify-between cursor-pointer ${
                          active
                            ? "border-[#E84A27] bg-[#FFF1EE] text-[#0B132B]"
                            : "border-[#E2E8F0] bg-white text-[#475569] hover:border-[#0B132B]"
                        }`}
                      >
                        <span>{slot.label}</span>
                        <span className="font-mono text-[11px]">
                          {formatIstTime12(slot.startsAt)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Club / Event Purpose */}
              <div>
                <label className="block text-[11.5px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Club / Event Purpose
                </label>
                <input
                  type="text"
                  required
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="e.g., Lambda Club Hackathon Workshop"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E8F0] focus:border-[#0B132B] text-[16px] sm:text-[13.5px] text-[#0B132B] outline-none"
                />
              </div>

              {/* Faculty in Charge */}
              <div>
                <label className="block text-[11.5px] font-bold uppercase tracking-wider text-[#475569] mb-1">
                  Faculty in Charge
                </label>
                <select
                  value={facultyId}
                  onChange={(e) => setFacultyId(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-[#E2E8F0] bg-white text-[16px] sm:text-[13.5px] text-[#0B132B]"
                >
                  {faculty.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.fullName} ({f.department})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={submitting || !selectedSlot}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#E84A27] hover:bg-[#d13f20] text-white text-[14px] font-bold cursor-pointer transition-colors disabled:opacity-60"
              >
                {submitting ? "Holding Slot..." : "Request & Hold Slot"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
