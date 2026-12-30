"use client";

import Link from "next/link";
import { useState } from "react";
import { PortalMiniMap3D } from "@/components/PortalMiniMap3D";
import { OFFICIAL_IITH_ROOMS } from "@/lib/iith-rooms-data";

const SLUG_LABELS: Record<string, string> = {
  "convention-centre-cce": "Convention Centre (CCE)",
  "lecture-hall-complex-lhc": "Lecture Hall Complex (LHC)",
  "academic-blocks": "Academic Blocks",
  "library-knowledge-resource-center": "Library (KRC)",
  "oat-open-air-theatre": "OAT — Open Air Theatre",
  "sports-complex": "Sports Complex",
};

export default function PortalCampusPage() {
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);

  const matchingRooms = selectedSlug
    ? OFFICIAL_IITH_ROOMS.filter((r) => r.buildingSlug === selectedSlug)
    : [];

  return (
    <div className="space-y-4">
      <div>
        <p className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#E84A27]">
          IIT Hyderabad · Spatial View
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#0B132B]">
          Campus Map
        </h1>
        <p className="text-[14px] text-[#475569] mt-0.5">
          Click any bookable building pin to zoom in and inspect its rooms.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className={selectedSlug ? "lg:col-span-8" : "lg:col-span-12"}>
          <PortalMiniMap3D
            focusBuildingSlug={selectedSlug}
            heightClass="h-[460px] lg:h-[calc(100vh-190px)] min-h-[420px]"
            onSelectBuilding={(slug) => setSelectedSlug(slug)}
          />
        </div>

        {selectedSlug && (
          <aside className="lg:col-span-4 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <div>
                <p className="font-mono text-[10.5px] font-bold uppercase text-[#E84A27]">
                  Bookable Building
                </p>
                <h2 className="text-xl font-bold text-[#0B132B]">
                  {SLUG_LABELS[selectedSlug] ?? selectedSlug}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSlug(null)}
                className="text-[12px] font-bold text-[#475569] hover:text-[#0B132B] cursor-pointer"
              >
                Close &times;
              </button>
            </div>

            {matchingRooms.length === 0 ? (
              <p className="text-[13.5px] text-[#475569]">
                Shared facility managed through the Room Register.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {matchingRooms.map((r) => (
                  <li
                    key={r.id}
                    className="p-3 rounded-lg border border-[#E2E8F0] bg-[#FAFAFA] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-[14px] font-bold text-[#0B132B] truncate">{r.name}</p>
                      <p className="text-[11.5px] text-[#475569]">{r.capacity} seats</p>
                    </div>
                    <Link
                      href={`/rooms?room=${encodeURIComponent(r.id)}`}
                      className="px-3 py-1.5 rounded-md bg-[#E84A27] hover:bg-[#d13f20] text-white text-[12px] font-bold shrink-0"
                    >
                      Book &rarr;
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <Link
              href="/rooms"
              className="w-full min-h-[42px] px-4 rounded-lg bg-[#0B132B] text-white text-[13.5px] font-bold inline-flex items-center justify-center"
            >
              Open Full Room Register &rarr;
            </Link>
          </aside>
        )}
      </div>
    </div>
  );
}
