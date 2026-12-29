import { Suspense } from "react";
import type { Metadata } from "next";
import { RoomsRegister } from "@/components/RoomsRegister";
import { todayIstDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rooms",
};

export default function HomePage() {
  return (
    <Suspense fallback={<div className="skeleton h-48 w-full" />}>
      <RoomsRegister initialDateIst={todayIstDate()} />
    </Suspense>
  );
}
