"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  formatIstDayShort,
  getIstDateRange,
  minutesFromGridStart,
  todayIstDate,
} from "@/lib/time";
import type { FacultySummary, FreeSlot, Room, RoomRibbonData } from "@/lib/types";
import { useSession } from "./AppShell";
import { RequestSheet } from "./RequestSheet";

const RIBBON_MINUTES = (22 - 8) * 60; // 8 am to 10 pm

export function RoomsRegister({ initialDateIst }: { initialDateIst: string }) {
  const router = useRouter();
  const { user, notify, refreshKey, bumpRefresh } = useSession();
  const [dateIst, setDateIst] = useState(initialDateIst);
  const [roomsData, setRoomsData] = useState<RoomRibbonData[]>([]);
  const [faculty, setFaculty] = useState<FacultySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sheetState, setSheetState] = useState<{
    open: boolean;
    roomId: string | null;
    slot: FreeSlot | null;
  }>({ open: false, roomId: null, slot: null });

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
      setRoomsData(data.rooms ?? []);
      setFaculty(data.faculty ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error.");
    } finally {
      setLoading(false);
    }
  }, [dateIst]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms, refreshKey]);

  const allRooms: Room[] = roomsData.map((d) => d.room);
  const selectedRoom = allRooms.find((r) => r.id === sheetState.roomId) ?? null;

  function openRoom(entry: RoomRibbonData, slot?: FreeSlot) {
    setSheetState({
      open: true,
      roomId: entry.room.id,
      slot: slot ?? entry.nextFreeHour,
    });
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[34px] font-bold leading-tight tracking-tight text-board">
          Rooms
        </h1>
        <p className="text-[15px] text-board/75 mt-1">
          Pick a day, then tap a classroom to request it.
        </p>
      </div>

      {/* 7-day date strip */}
      <div
        className="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4"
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
              className={`min-h-[60px] min-w-[64px] px-2 rounded border flex flex-col items-center justify-center shrink-0 cursor-pointer ${
                active
                  ? "bg-board text-sheet border-board"
                  : "bg-sheet text-board border-line hover:border-board"
              }`}
            >
              <span className="text-[13px] opacity-85">{parts.weekday}</span>
              <span className="text-[22px] font-bold leading-none tabular mt-0.5">
                {parts.dayNum}
              </span>
            </button>
          );
        })}
      </div>

      {/* Pattern + word legend (never color alone) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-board/85 border-b border-line pb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-5 h-3 border border-line bg-sheet inline-block" />
          Free
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-5 h-3 border border-brass pattern-pending inline-block" />
          Pending
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-5 h-3 border border-board pattern-booked inline-block" />
          Booked
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-5 h-3 border border-board/40 pattern-blocked inline-block" />
          Blocked
        </span>
      </div>

      {error && (
        <div className="border border-alert text-alert bg-sheet rounded p-4 text-[15px]">
          {error}
        </div>
      )}

      {loading && roomsData.length === 0 ? (
        <p className="py-8 text-[15px] text-board/75">Loading classroom register...</p>
      ) : (
        <div className="divide-y divide-line border-t border-b border-line bg-sheet">
          {roomsData.map((entry) => {
            const { room, allocations, freeRanges } = entry;
            return (
              <div key={room.id} className="px-4 py-4 space-y-3">
                {/* Room header row */}
                <button
                  type="button"
                  onClick={() => openRoom(entry)}
                  className="w-full min-h-[44px] flex items-baseline justify-between gap-3 text-left cursor-pointer group"
                >
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 min-w-0">
                    <span className="text-[22px] font-bold text-board group-hover:underline underline-offset-4">
                      {room.name}
                    </span>
                    <span className="text-[15px] text-board/75">
                      {room.capacity} seats, {room.hasProjector ? "projector" : "no projector"}
                    </span>
                  </div>
                  <span className="text-[13px] font-semibold text-brass shrink-0">
                    Request
                  </span>
                </button>

                {/* 8 am – 10 pm day ribbon */}
                <div>
                  <div
                    className="relative h-7 w-full border border-line bg-paper overflow-hidden"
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
                          {width >= 14 && (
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
                  <div className="flex justify-between text-[13px] text-board/65 tabular mt-1">
                    <span>8 am</span>
                    <span>1 pm</span>
                    <span>5 pm</span>
                    <span>10 pm</span>
                  </div>
                </div>

                {/* Free-range chips */}
                <div className="flex flex-wrap gap-2">
                  {freeRanges.length === 0 ? (
                    <span className="text-[13px] text-board/70">
                      No open slots left today. Pick another day above.
                    </span>
                  ) : (
                    freeRanges.map((fr) => {
                      // Offer a 1-hour request starting at the free range start (capped to end)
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
                          onClick={() => openRoom(entry, prefill)}
                          className="min-h-[44px] px-3 rounded border border-line bg-paper text-[15px] text-board tabular hover:border-board cursor-pointer"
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
      )}

      {selectedRoom && (
        <RequestSheet
          open={sheetState.open}
          onClose={() => setSheetState((s) => ({ ...s, open: false }))}
          room={selectedRoom}
          allRooms={allRooms}
          dateIst={dateIst}
          initialSlot={sheetState.slot}
          faculty={faculty}
          user={user}
          onPickRoom={(roomId) => setSheetState((s) => ({ ...s, roomId }))}
          onCreated={(booking) => {
            notify(`Room requested: ${booking.roomName}`);
            bumpRefresh();
            router.push("/bookings");
          }}
        />
      )}
    </div>
  );
}
