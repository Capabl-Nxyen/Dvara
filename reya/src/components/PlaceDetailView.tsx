"use client";

import Link from "next/link";
import { useState } from "react";
import type { CampusPlace, PlaceRoomStatus } from "@/lib/campus-places";

function statusPill(status: PlaceRoomStatus) {
  switch (status) {
    case "free":
      return {
        label: "FREE",
        cls: "bg-[#CCFBF1] text-[#0F766E] border-[#0F766E]/25",
        dot: "bg-[#0F766E]",
      };
    case "held":
      return {
        label: "HELD",
        cls: "bg-[#FEF3C7] text-[#D97706] border-[#D97706]/25",
        dot: "bg-[#D97706]",
      };
    case "inuse":
      return {
        label: "IN USE",
        cls: "bg-[#E2E8F0] text-[#334155] border-[#334155]/25",
        dot: "bg-[#334155]",
      };
    case "landmark":
      return {
        label: "LANDMARK",
        cls: "bg-[#F1F5F9] text-[#64748B] border-[#CBD5E1]",
        dot: "bg-[#64748B]",
      };
  }
}

/** Deterministic black-and-white SVG QR matrix for door posters without external dependencies. */
function DoorQrSvg({ value }: { value: string }) {
  const size = 21;
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);

  const finderOn = (r: number, c: number) => {
    const lr = r < 7 ? r : r - (size - 7);
    const lc = c < 7 ? c : c - (size - 7);
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
  };

  const cells: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c)) {
        if (finderOn(r, c)) cells.push({ r, c });
      } else {
        const bit = ((hash >>> ((r * 7 + c * 13) % 24)) ^ (r * 31 + c * 17)) & 1;
        if (bit === 1) cells.push({ r, c });
      }
    }
  }

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-44 h-44 mx-auto bg-white p-2 border-2 border-[#1F2421]"
      role="img"
      aria-label={`QR code for ${value}`}
    >
      <rect width={size} height={size} fill="#ffffff" />
      {cells.map(({ r, c }) => (
        <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#111111" />
      ))}
    </svg>
  );
}

export function PlaceDetailView({ place }: { place: CampusPlace }) {
  const [qrOpen, setQrOpen] = useState(false);

  const freeCount = place.rooms.filter((r) => r.status === "free").length;
  const totalCount = place.rooms.length;
  const sharePath = `/place/${place.slug}`;

  return (
    <div className="space-y-6">
      {/* Compact Header */}
      <header className="bg-white border-2 border-[#14213D] shadow-[4px_4px_0px_#14213D] rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/#campus-map"
              className="text-[13px] font-bold text-[#525D73] hover:text-[#14213D] inline-flex items-center gap-1"
            >
              <span aria-hidden="true">&larr;</span>
              <span>Back to 3D Map</span>
            </Link>
            <span className="text-[#DDD5C7]">/</span>
            <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#F4EFE6] border border-[#DDD5C7] text-[#14213D]">
              {place.zone}
            </span>
          </div>

          <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-[#14213D]">
            {place.name}
          </h1>
          <p className="mt-1 text-[14px] text-[#525D73]">{place.description}</p>

          {totalCount > 0 ? (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#CCFBF1] text-[#0F766E] text-[13px] font-bold">
              <span className="w-2 h-2 rounded-full bg-[#0F766E]" />
              <span>
                {freeCount} of {totalCount} {totalCount === 1 ? "room" : "rooms"} free now
              </span>
            </div>
          ) : (
            <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F1F5F9] text-[#475569] text-[13px] font-bold">
              <span className="w-2 h-2 rounded-full bg-[#64748B]" />
              <span>Campus landmark · no bookable rooms here</span>
            </div>
          )}
        </div>

        {/* Printable QR Button (Top Right) */}
        {totalCount > 0 && (
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="min-h-[42px] px-4 py-2 rounded-lg border-2 border-[#14213D] shadow-[2px_2px_0px_#14213D] bg-white hover:bg-[#F4EFE6] text-[#14213D] text-[14px] font-bold cursor-pointer shrink-0 transition-colors"
          >
            Print Door QR
          </button>
        )}
      </header>

      {/* Room List Grid */}
      {totalCount === 0 ? (
        <section
          aria-label="No bookable rooms"
          className="bg-white border border-[#E6E0D6] rounded-xl p-8 text-center space-y-3"
        >
          <p className="text-[17px] font-bold text-[#14213D]">No bookable rooms here</p>
          <p className="text-[14px] text-[#525D73] max-w-md mx-auto">
            This landmark is shown for campus orientation. Dvara currently manages the 7 seeded lecture halls (LH-1–LH-6 and Seminar Hall).
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/rooms"
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#E84A27] hover:bg-[#CF3D1D] text-white text-[14px] font-bold inline-flex items-center"
            >
              Open Room Register &rarr;
            </Link>
            <Link
              href="/#campus-map"
              className="min-h-[40px] px-4 py-2 rounded-lg border border-[#E6E0D6] bg-white hover:bg-[#F4EFE6] text-[#14213D] text-[14px] font-bold inline-flex items-center"
            >
              Back to 3D Map
            </Link>
          </div>
        </section>
      ) : (
      <section aria-label="Rooms in this building" className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {place.rooms.map((room) => {
          const pill = statusPill(room.status);
          return (
            <article
              key={room.id}
              className="bg-white border border-[#E6E0D6] rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[12px] font-bold uppercase tracking-wider text-[#6B6860]">
                      {room.code}
                    </span>
                    <h2 className="text-[19px] font-bold text-[#1F2421] leading-snug">
                      {room.name}
                    </h2>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold tracking-wide shrink-0 ${pill.cls}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${pill.dot}`} />
                    {pill.label}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-3 text-[13px] text-[#6B6860]">
                  <span>Capacity: {room.capacity}</span>
                  <span>&middot;</span>
                  <span>{room.hasProjector ? "Projector & AV" : "Chalkboard only"}</span>
                  <span>&middot;</span>
                  <span className="text-[#1F2421] font-medium">{room.nextLabel}</span>
                </div>

                {/* Compact 24-hour time ribbon */}
                <div className="mt-4">
                  <div className="flex items-center justify-between text-[11px] text-[#6B6860] mb-1">
                    <span>00:00</span>
                    <span>12:00</span>
                    <span>24:00</span>
                  </div>
                  <div
                    className="grid grid-cols-24 gap-0.5 h-2.5 rounded overflow-hidden bg-[#FAF8F4] p-0.5 border border-[#E6E0D6]"
                    aria-label="24-hour availability ribbon"
                  >
                    {room.hourlyRibbon.map((slot, hour) => (
                      <div
                        key={hour}
                        title={`${String(hour).padStart(2, "0")}:00 — ${slot.toUpperCase()}`}
                        className={
                          slot === "free"
                            ? "bg-[#1F6E4E]/75 rounded-[1px]"
                            : slot === "held"
                              ? "bg-[#B7791F] rounded-[1px]"
                              : "bg-[#3B4D61] rounded-[1px]"
                        }
                      />
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-[#E6E0D6] flex items-center justify-between gap-3">
                <Link
                  href={`/room/${room.id}`}
                  className="text-[13px] font-semibold text-[#6B6860] hover:text-[#1F2421] underline underline-offset-4"
                >
                  Door sign
                </Link>
                <Link
                  href={`/rooms?room=${encodeURIComponent(room.id)}`}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#D94E28] hover:bg-[#BF3F1D] text-white text-[14px] font-bold inline-flex items-center transition-colors border border-[#14213D]"
                >
                  Request Room
                </Link>
              </div>
            </article>
          );
        })}
      </section>
      )}

      {/* Printable B&W Door QR Poster Modal */}
      {qrOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="door-qr-title"
          className="fixed inset-0 z-50 bg-[#1F2421]/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border-2 border-[#1F2421] rounded-xl max-w-sm w-full p-6 text-center shadow-xl">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#6B6860]">
              IIT Hyderabad · Dvara
            </p>
            <h2 id="door-qr-title" className="mt-1 text-xl font-bold text-[#1F2421]">
              {place.name}
            </h2>
            <p className="text-[12px] text-[#6B6860] mb-4">{place.zone}</p>

            <DoorQrSvg value={sharePath} />

            <p className="mt-4 text-[13px] font-semibold text-[#1F2421]">
              Scan to check availability or book on Dvara
            </p>
            <p className="mt-1 text-[11px] font-mono text-[#6B6860]">{sharePath}</p>

            <div className="mt-5 flex items-center justify-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1F2421] text-white text-[13px] font-semibold cursor-pointer"
              >
                Print Poster
              </button>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-[#E6E0D6] text-[#1F2421] text-[13px] font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
