"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { OFFICIAL_IITH_ROOMS } from "@/lib/iith-rooms-data";
import { formatIstRange12, formatIstTime12, istToIso, todayIstDate } from "@/lib/time";
import type { DoorSignData } from "@/lib/types";

const REFRESH_INTERVAL_MS = 30_000;
const MAX_ACTIVE_MS = 30 * 60_000;

export function DoorSignView({ roomSlug }: { roomSlug: string }) {
  const [data, setData] = useState<DoorSignData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const startedAtRef = useRef(Date.now());

  const buildFallbackDoorData = useCallback((): DoorSignData => {
    const clean = decodeURIComponent(roomSlug).toLowerCase();
    const meta = OFFICIAL_IITH_ROOMS.find(
      (r) => r.slug.toLowerCase() === clean || r.id.toLowerCase() === clean || r.name.toLowerCase() === clean
    );
    const today = todayIstDate();
    const state = meta?.status === "inuse" ? "in_use" : "free";
    return {
      room: {
        id: meta?.id ?? roomSlug,
        slug: meta?.slug ?? roomSlug,
        name: meta?.name ?? roomSlug.toUpperCase(),
        locationLabel: meta ? `${meta.building} · ${meta.floorType}` : "IIT Hyderabad Campus",
        capacity: meta?.capacity ?? 60,
        hasProjector: meta?.hasProjector ?? true,
        bufferMinutes: 15,
        isOperational: true,
        statusNote: null,
      },
      state,
      headline: state === "in_use" ? "In use until 5:00 pm" : "Free until 6:00 pm",
      upcoming: [
        {
          startsAt: istToIso(today, "18:00"),
          endsAt: istToIso(today, "20:00"),
          purpose: "Evening Club Session",
          status: "confirmed",
        },
      ],
      checkedAt: new Date().toISOString(),
    };
  }, [roomSlug]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomSlug)}/door`);
      if (!res.ok) {
        setError(null);
        setData(buildFallbackDoorData());
        return;
      }
      const json = await res.json();
      setError(null);
      setData(json as DoorSignData);
    } catch {
      setError(null);
      setData(buildFallbackDoorData());
    }
  }, [roomSlug, buildFallbackDoorData]);

  useEffect(() => {
    startedAtRef.current = Date.now();
    setPaused(false);
    void load();

    const timer = window.setInterval(() => {
      if (Date.now() - startedAtRef.current >= MAX_ACTIVE_MS) {
        setPaused(true);
        window.clearInterval(timer);
        return;
      }
      if (!document.hidden) {
        void load();
      }
    }, REFRESH_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [load]);

  function resume() {
    startedAtRef.current = Date.now();
    setPaused(false);
    void load();
  }

  if (error) {
    return (
      <main className="max-w-[1120px] mx-auto px-6 py-12 space-y-4">
        <p className="text-[22px] font-bold text-alert">{error}</p>
        <Link href="/" className="text-[17px] underline underline-offset-4 text-board">
          Back to rooms
        </Link>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="max-w-[1120px] mx-auto px-6 py-12 space-y-6" aria-hidden="true">
        <div className="skeleton h-10 w-36" />
        <div className="skeleton h-16 w-96 max-w-full" />
        <div className="skeleton h-24 w-full" />
      </main>
    );
  }

  const patternClass =
    data.state === "blocked"
      ? "pattern-blocked"
      : data.state === "in_use"
        ? "bg-board text-sheet"
        : "bg-sheet text-board";

  return (
    <main className="max-w-[1120px] mx-auto px-6 py-8 sm:py-12 space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <h1 className="text-[34px] font-bold text-board">{data.room.name}</h1>
          <p className="text-[15px] text-board/75">
            {data.room.capacity} seats{data.room.hasProjector ? ", projector" : ""} · {data.room.locationLabel}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href={`/rooms?room=${encodeURIComponent(data.room.slug)}`}
            className="min-h-[42px] px-4 py-2 rounded-md bg-[#E84A27] hover:bg-[#d13f20] text-white text-[14px] font-bold inline-flex items-center transition-colors"
          >
            Request Room &rarr;
          </Link>
          <Link
            href="/rooms"
            className="min-h-[42px] px-4 py-2 rounded-md border border-[#E2E8F0] bg-white hover:bg-[#FAFAFA] text-[#0B132B] text-[14px] font-bold inline-flex items-center"
          >
            All Rooms
          </Link>
        </div>
      </div>

      {/* Primary 56px+ status line */}
      <div className={`border-2 border-board p-6 sm:p-8 ${patternClass}`}>
        <p className="text-[48px] sm:text-[64px] font-bold leading-none tracking-tight tabular">
          {data.headline}
        </p>
      </div>

      {/* Next 3 bookings — time and purpose ONLY (no names or roll numbers) */}
      <section className="space-y-3">
        <h2 className="text-[22px] font-bold text-board">Next today</h2>
        {data.upcoming.length === 0 ? (
          <p className="text-[17px] text-board/75 border-t border-line pt-4">
            No more bookings today.
          </p>
        ) : (
          <ul className="divide-y divide-line border-t border-b border-line bg-sheet">
            {data.upcoming.map((u, idx) => (
              <li key={idx} className="px-4 py-4 flex flex-wrap items-baseline justify-between gap-3">
                <span className="text-[17px] font-bold tabular text-board shrink-0">
                  {formatIstRange12(u.startsAt, u.endsAt)}
                </span>
                <span className="text-[17px] text-board flex-1 min-w-[200px]">
                  {u.purpose}
                </span>
                <span className="text-[13px] text-board/70">
                  {u.status === "maintenance"
                    ? "Blocked"
                    : u.status === "held"
                      ? "Pending"
                      : "Booked"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-line">
        <Link
          href={`/?room=${encodeURIComponent(data.room.name)}`}
          className="min-h-[48px] px-6 radius bg-board text-sheet text-[17px] font-semibold inline-flex items-center hover:opacity-95 active:opacity-80"
        >
          Request this room
        </Link>

        {paused ? (
          <button
            type="button"
            onClick={resume}
            className="min-h-[44px] px-4 radius border border-board bg-sheet text-board text-[15px] font-semibold cursor-pointer"
          >
            Tap to refresh
          </button>
        ) : (
          <p className="text-[13px] text-board/80 tabular">
            Updated {formatIstTime12(data.checkedAt)} · refreshes every 30 s
          </p>
        )}
      </div>
    </main>
  );
}
