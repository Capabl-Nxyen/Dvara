import { SlotLockApp } from "@/components/SlotLockApp";
import { todayIstDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialDateIst = todayIstDate();
  return <SlotLockApp initialDateIst={initialDateIst} />;
}
