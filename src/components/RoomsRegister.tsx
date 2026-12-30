"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  formatIstDayShort,
  getIstDateRange,
  istToIso,
  minutesFromGridStart,
  todayIstDate,
} from "@/lib/time";
import type { FacultySummary, FreeSlot, Room, RoomRibbonData } from "@/lib/types";
import { useSession } from "./AppShell";
import { RequestFormContent, RequestSheet } from "./RequestSheet";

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

  const { user, notify, refreshKey, bumpRefresh, registerGuideBooking } = useSession();
  const [dateIst, setDateIst] = useState(initialDateIst);
  const [roomsData, setRoomsData] = useState<RoomRibbonData[]>([]);
  const [faculty, setFaculty] = useState<FacultySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<FreeSlot | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const lastTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Search-by-need filter chips (seats, projector, time)
  const [minSeats, setMinSeats] = useState<0 | 40 | 60 | 120>(0);
  const [needProjector, setNeedProjector] = useState(false);
  const [timeFilter, setTimeFilter] = useState<"any" | "18:00" | "20:00">("any");

  const dates = getIstDateRange(todayIstDate(), 7);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/rooms?date=${dateIst}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not load rooms.");
        return;
      }
      const list: RoomRibbonData[] = data.rooms ?? [];
      setRoomsData(list);
      setFaculty(data.faculty ?? []);

      if (preselectRoom) {
        const match = list.find(
          (d) =>
            d.room.name.toLowerCase() === preselectRoom.toLowerCase() ||
            d.room.slug === preselectRoom.toLowerCase()
        );
        if (match) {
          setSelectedRoomId(match.room.id);
          setSelectedSlot(match.nextFreeHour);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
  }, [dateIst, preselectRoom]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms, refreshKey]);

  const allRooms: Room[] = roomsData.map((d) => d.room);
  const selectedRoom = allRooms.find((r) => r.id === selectedRoomId) ?? null;

  const hasFilters = minSeats > 0 || needProjector || timeFilter !== "any";
  const matchesNeed = (entry: RoomRibbonData): boolean => {
    if (minSeats > 0 && entry.room.capacity < minSeats) return false;
    if (needProjector && !entry.room.hasProjector) return false;
    if (timeFilter !== "any") {
      const startMs = new Date(istToIso(dateIst, timeFilter)).getTime();
      const endMs = startMs + 3_600_000;
      const busy = entry.allocations.some(
        (a) => startMs < new Date(a.effectiveUntil).getTime() && endMs > new Date(a.startsAt).getTime()
      );
      if (busy) return false;
    }
    return true;
  };
  const visibleRooms = hasFilters
    ? [...roomsData].sort((a, b) => Number(matchesNeed(b)) - Number(matchesNeed(a)))
    : roomsData;
  const matchCount = hasFilters ? roomsData.filter(matchesNeed).length : roomsData.length;

  function openRoom(entry: RoomRibbonData, trigger?: HTMLButtonElement | null, slot?: FreeSlot) {
    if (trigger) lastTriggerRef.current = trigger;
    setSelectedRoomId(entry.room.id);
    setSelectedSlot(slot ?? entry.nextFreeHour);
    if (window.innerWidth < 768) {
      setMobileSheetOpen(true);
    }
  }

  function closeMobileSheet() {
    setMobileSheetOpen(false);
    window.setTimeout(() => lastTriggerRef.current?.focus(), 20);
  }

  return (
    <div className="space-y-6">
      <div className="max-w-[70ch]">
        <h1 className="text-[34px] font-bold leading-tight text-board">Rooms</h1>
      </div>

      {/* 7-day date strip — fits cleanly on laptop without scrolling */}
      <div
        className="grid grid-cols-7 gap-1 sm:gap-2"
        role="tablist"
        aria-label="Choose date"
      >
        {dates.map((d) => {
          const parts = formatIstDayShort(d);
          const active = d === dateIst;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setDateIst(d)}
              className={`min-h-[56px] px-1 radius border flex flex-col items-center justify-center cursor-pointer active:opacity-80 ${
                active
                  ? "bg-board text-sheet border-board"
                  : "bg-sheet text-board border-line hover:border-board"
              }`}
            >
              <span className="text-[13px] opacity-85 leading-none">{parts.weekday.slice(0, 3)}</span>
              <span className="text-[17px] sm:text-[22px] font-bold leading-none tabular mt-1">
                {parts.dayNum}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search by need: seats, projector, time */}
      <div className="flex flex-wrap items-center gap-2 text-[13px]" role="group" aria-label="Filter rooms">
        {([0, 40, 60, 120] as const).map((cap) => (
          <button
            key={cap}
            type="button"
            onClick={() => setMinSeats(cap)}
            className={`min-h-[36px] px-3 radius border cursor-pointer ${
              minSeats === cap
                ? "bg-board text-sheet border-board font-semibold"
                : "bg-sheet text-board border-line hover:border-board"
            }`}
          >
            {cap === 0 ? "Any seats" : `${cap}+ seats`}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setNeedProjector((p) => !p)}
          className={`min-h-[36px] px-3 radius border cursor-pointer ${
            needProjector
              ? "bg-board text-sheet border-board font-semibold"
              : "bg-sheet text-board border-line hover:border-board"
          }`}
        >
          Projector
        </button>
        {([
          { id: "any", label: "Any time" },
          { id: "18:00", label: "Free 6 pm" },
          { id: "20:00", label: "Free 8 pm" },
        ] as const).map((tf) => (
          <button
            key={tf.id}
            type="button"
            onClick={() => setTimeFilter(tf.id)}
            className={`min-h-[36px] px-3 radius border cursor-pointer ${
              timeFilter === tf.id
                ? "bg-board text-sheet border-board font-semibold"
                : "bg-sheet text-board border-line hover:border-board"
            }`}
          >
            {tf.label}
          </button>
        ))}
        {hasFilters && (
          <span className="text-brass font-medium px-1">
            {matchCount} matching {matchCount === 1 ? "room" : "rooms"}
          </span>
        )}
      </div>

      {/* Pattern + word legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-board/85 border-b border-line pb-3">
        <span className="inline-flex items-center gap-2">
          <span className="w-5 h-3 border border-line bg-sheet inline-block" />
          Free
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 h-3 border border-brass pattern-pending inline-block" />
          Pending
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 h-3 border border-board pattern-booked inline-block" />
          Booked
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-5 h-3 border border-board/40 pattern-blocked inline-block" />
          Blocked
        </span>
      </div>

      {error && (
        <div className="border border-alert text-alert bg-sheet radius p-4 text-[15px] flex flex-wrap items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadRooms()}
            className="min-h-[44px] px-4 radius border border-alert bg-sheet text-alert font-semibold cursor-pointer"
          >
            Try again
          </button>
        </div>
      )}

      {/* Laptop layout: room rows left, 400px request panel right */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-6 items-start">
        {/* Room rows */}
        <div className="divide-y divide-line border-t border-b border-line bg-sheet">
          {loading && roomsData.length === 0
            ? Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-4 py-4 space-y-3" aria-hidden="true">
                  <div className="skeleton h-6 w-40" />
                  <div className="skeleton h-6 w-full" />
                  <div className="flex gap-2">
                    <div className="skeleton h-11 w-36" />
                    <div className="skeleton h-11 w-36" />
                  </div>
                </div>
              ))
            : visibleRooms.map((entry) => {
                const { room, allocations, freeRanges } = entry;
                const isSelected = room.id === selectedRoomId;
                const matched = !hasFilters || matchesNeed(entry);
                return (
                  <div
                    key={room.id}
                    className={`px-4 py-4 space-y-3 ${
                      isSelected ? "md:border-l-4 md:border-l-board bg-paper/40" : ""
                    } ${!matched ? "opacity-45" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={(e) => openRoom(entry, e.currentTarget)}
                      className="w-full min-h-[44px] flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-left cursor-pointer group active:opacity-80"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="text-[22px] font-bold text-board group-hover:underline underline-offset-4">
                          {room.name}
                        </span>
                        <span className="text-[15px] text-board/75">
                          {room.capacity} seats, {room.hasProjector ? "projector" : "no projector"}
                        </span>
                      </div>
                    </button>

                    {/* 8 am – 10 pm ribbon with hour labels */}
                    <div>
                      <div
                        role="img"
                        className="relative h-6 w-full border border-line bg-paper overflow-hidden"
                        aria-label={`${room.name} schedule from 8 am to 10 pm`}
                      >
                        {allocations.map((a) => {
                          const rawS = minutesFromGridStart(a.startsAt, dateIst);
                          const rawE = minutesFromGridStart(a.effectiveUntil, dateIst);
                          const left = Math.max(0, (rawS / RIBBON_MINUTES) * 100);
                          const right = Math.min(100, (rawE / RIBBON_MINUTES) * 100);
                          const width = right - left;
                          if (width <= 0) return null;

                          const cls =
                            a.status === "maintenance"
                              ? "pattern-blocked border-r border-board/40"
                              : a.status === "held"
                                ? "pattern-pending border-r border-brass"
                                : "pattern-booked border-r border-sheet/30";
                          const word =
                            a.status === "maintenance"
                              ? "Blocked"
                              : a.status === "held"
                                ? "Pending"
                                : a.status === "key_out"
                                  ? "Key out"
                                  : "Booked";

                          return (
                            <div
                              key={a.id}
                              style={{ left: `${left}%`, width: `${width}%` }}
                              className={`absolute top-0 bottom-0 flex items-center justify-center overflow-hidden ${cls}`}
                              title={`${word}: ${a.purpose}`}
                            >
                              {width >= 16 && (
                                <span
                                  className={`text-[11px] font-semibold truncate px-1 ${
                                    a.status === "confirmed" || a.status === "key_out"
                                      ? "text-sheet"
                                      : "text-board"
                                  }`}
                                >
                                  {word}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-[13px] text-board/80 tabular mt-1">
                        {HOUR_MARKS.map((m) => (
                          <span key={m.h}>{m.label}</span>
                        ))}
                      </div>
                    </div>

                    {/* Free-range chips */}
                    <div className="flex flex-wrap gap-2">
                      {freeRanges.length === 0 ? (
                        <span className="text-[13px] text-board/70">
                          Full today. Pick another day.
                        </span>
                      ) : (
                        freeRanges.map((fr) => {
                          const endMs = Math.min(
                            new Date(fr.endsAt).getTime(),
                            new Date(fr.startsAt).getTime() + 60 * 60_000
                          );
                          const prefill: FreeSlot = {
                            startsAt: fr.startsAt,
                            endsAt: new Date(endMs).toISOString(),
                            label: fr.label,
                          };
                          return (
                            <button
                              key={fr.startsAt}
                              type="button"
                              onClick={(e) => openRoom(entry, e.currentTarget, prefill)}
                              className="min-h-[44px] px-3 radius border border-line bg-paper text-[15px] text-board tabular hover:border-board cursor-pointer active:bg-line"
                            >
                              {fr.label}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
        </div>

        {/* Desktop sticky 400px request panel */}
        <aside className="hidden md:block bg-sheet border border-line p-6 sticky top-6">
          {selectedRoom ? (
            <RequestFormContent
              room={selectedRoom}
              allRooms={allRooms}
              dateIst={dateIst}
              initialSlot={selectedSlot}
              faculty={faculty}
              user={user}
              onPickRoom={setSelectedRoomId}
              onCreated={(booking) => {
                registerGuideBooking(booking.id);
                notify(`Room requested: ${booking.roomName}`);
                bumpRefresh();
                router.push("/bookings");
              }}
            />
          ) : (
            <div className="py-12 space-y-2">
              <p className="text-[22px] font-bold text-board">Pick a room to request it</p>
              <p className="text-[15px] text-board/75">
                Tap any room row or free-time chip on the left.
              </p>
            </div>
          )}
        </aside>
      </div>

      {/* Mobile bottom sheet */}
      {selectedRoom && (
        <RequestSheet
          open={mobileSheetOpen}
          onClose={closeMobileSheet}
          room={selectedRoom}
          allRooms={allRooms}
          dateIst={dateIst}
          initialSlot={selectedSlot}
          faculty={faculty}
          user={user}
          onPickRoom={setSelectedRoomId}
          onCreated={(booking) => {
            registerGuideBooking(booking.id);
            notify(`Room requested: ${booking.roomName}`);
            setMobileSheetOpen(false);
            bumpRefresh();
            router.push("/bookings");
          }}
        />
      )}
    </div>
  );
}
