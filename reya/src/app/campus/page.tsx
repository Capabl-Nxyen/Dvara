"use client";

import { useRouter } from "next/navigation";
import { PortalMiniMap3D } from "@/components/PortalMiniMap3D";

export default function PortalCampusPage() {
  const router = useRouter();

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
          Click any bookable building pin to zoom in and open its room register.
        </p>
      </div>

      <PortalMiniMap3D
        heightClass="h-[calc(100vh-190px)] min-h-[500px]"
        onSelectBuilding={(slug) => {
          window.setTimeout(() => {
            router.push(`/place/${slug}`);
          }, 550);
        }}
      />
    </div>
  );
}
