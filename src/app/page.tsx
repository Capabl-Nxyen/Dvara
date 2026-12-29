import { RoomsRegister } from "@/components/RoomsRegister";
import { todayIstDate } from "@/lib/time";

export const dynamic = "force-dynamic";

export default function HomePage() {
  return <RoomsRegister initialDateIst={todayIstDate()} />;
}
