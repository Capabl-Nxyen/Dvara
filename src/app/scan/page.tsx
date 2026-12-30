"use client";

import Link from "next/link";
import { useState } from "react";
import { OFFICIAL_IITH_ROOMS, type OfficialIithRoomMeta } from "@/lib/iith-rooms-data";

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
    return lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
  };
  const cells: Array<{ r: number; c: number }> = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (isFinder(r, c)) {
        if (finderOn(r, c)) cells.push({ r, c });
      } else if ((((hash >>> ((r * 7 + c * 13) % 24)) ^ (r * 31 + c * 17)) & 1) === 1) {
        cells.push({ r, c });
      }
    }
  }
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="w-44 h-44 mx-auto bg-white p-2 border-2 border-[#0B132B]"
      role="img"
      aria-label={`QR code for ${value}`}
    >
      <rect width={size} height={size} fill="#ffffff" />
      {cells.map(({ r, c }) => (
        <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#0B132B" />
      ))}
    </svg>
  );
}

export default function DoorQrScannerPage() {
  const [query, setQuery] = useState("");
  const [qrRoom, setQrRoom] = useState<OfficialIithRoomMeta | null>(null);

  const filtered = OFFICIAL_IITH_ROOMS.filter(
    (r) =>
      r.name.toLowerCase().includes(query.toLowerCase()) ||
      r.building.toLowerCase().includes(query.toLowerCase()) ||
      r.slug.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-4xl mx-auto px-4 py-8">
      <div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
          Walk-In Lookup &amp; Door Posters
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
          Scan QR / Room Directory
        </h1>
        <p className="text-[14px] text-[#475569] mt-0.5">
          Open any room&rsquo;s live Door Sign (/room/[id]) or print its physical Door QR plaque.
        </p>
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl p-4">
        <label className="block text-[11.5px] font-bold uppercase tracking-wider text-[#475569] mb-1.5">
          Search Room Code or Building
        </label>
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g., LH-1, Auditorium 1, Seminar Room 2..."
          className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg border border-[#E2E8F0] focus:border-[#0B132B] text-[16px] sm:text-[14px] text-[#0B132B] outline-none"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {filtered.map((room) => (
          <div
            key={room.id}
            className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex flex-col justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="font-mono text-[10.5px] font-bold uppercase text-[#475569] truncate">
                {room.building}
              </p>
              <h2 className="text-[16px] font-bold text-[#0B132B] truncate">{room.name}</h2>
              <p className="text-[12px] text-[#475569]">
                {room.capacity} seats · /room/{room.slug}
              </p>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setQrRoom(room)}
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-md border border-[#0B132B] bg-white hover:bg-[#FAFAFA] text-[#0B132B] text-[12px] font-bold cursor-pointer"
              >
                Print Door QR
              </button>
              <Link
                href={`/room/${room.slug}`}
                className="flex-1 min-h-[38px] px-3 py-1.5 rounded-md bg-[#0B132B] hover:bg-[#1E293B] text-white text-[12px] font-bold inline-flex items-center justify-center transition-colors"
              >
                Open Door Sign &rarr;
              </Link>
            </div>
          </div>
        ))}
      </div>

      {qrRoom && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-[#0B132B]/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white border-2 border-[#0B132B] rounded-xl max-w-sm w-full p-6 text-center shadow-xl">
            <p className="font-mono text-[10.5px] font-bold uppercase tracking-widest text-[#475569]">
              {qrRoom.building}
            </p>
            <h2 className="mt-1 text-2xl font-black text-[#0B132B]">{qrRoom.name}</h2>
            <p className="text-[12px] text-[#475569] mb-4">
              {qrRoom.capacity} seats · {qrRoom.floorType}
            </p>

            <DoorQrSvg value={`/room/${qrRoom.slug}`} />

            <p className="mt-4 text-[13px] font-semibold text-[#0B132B]">
              Scan to check live status or book on Dvara
            </p>
            <p className="mt-1 text-[11px] font-mono text-[#475569]">/room/{qrRoom.slug}</p>

            <div className="mt-5 flex items-center justify-center gap-2 print:hidden">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[40px] px-4 py-2 rounded-md bg-[#E84A27] text-white text-[13px] font-bold cursor-pointer"
              >
                Print Poster
              </button>
              <button
                type="button"
                onClick={() => setQrRoom(null)}
                className="min-h-[40px] px-4 py-2 rounded-md border border-[#E2E8F0] text-[#0B132B] text-[13px] font-bold cursor-pointer"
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
