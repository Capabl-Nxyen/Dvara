import { Suspense } from "react";
import type { Metadata } from "next";
import { RoomsRegister } from "@/components/RoomsRegister";
import { todayIstDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rooms",
  description:
    "View lecture-hall classroom availability from 8 am to 10 pm and request a room with faculty approval.",
};

export default function RoomsPage() {
  return (
    <Suspense fallback={<div className="skeleton h-48 w-full" />}>
      <RoomsRegister initialDateIst={todayIstDate()} />
    </Suspense>
  );
}
