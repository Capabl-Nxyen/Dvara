"use client";

import Link from "next/link";
import { useState } from "react";
import { OFFICIAL_IITH_ROOMS } from "@/lib/iith-rooms-data";

export default function DoorQrScannerPage() {
  const [query, setQuery] = useState("");

  const filtered = OFFICIAL_IITH_ROOMS.filter(
    (r) =>
      r.name.toLowerCase().includes(query.toLowerCase()) ||
      r.building.toLowerCase().includes(query.toLowerCase()) ||
      r.slug.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
          Walk-In Lookup
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
          Door QR Scanner
        </h1>
        <p className="text-[14px] text-[#475569] mt-0.5">
          Jump straight to any room&rsquo;s live Door Sign (/room/[id]) or filter by room code.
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
          className="w-full px-3.5 py-2.5 rounded-lg border border-[#E2E8F0] focus:border-[#0B132B] text-[14px] text-[#0B132B] outline-none"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {filtered.map((room) => (
          <div
            key={room.id}
            className="bg-white border border-[#E2E8F0] rounded-xl p-4 flex items-center justify-between gap-3"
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

            <Link
              href={`/room/${room.slug}`}
              className="px-3 py-2 rounded-lg bg-[#0B132B] hover:bg-[#1E293B] text-white text-[12px] font-bold shrink-0 transition-colors"
            >
              Open Door Sign &rarr;
            </Link>
          </div>
        ))}
      </div>
    </div>
  );
}
