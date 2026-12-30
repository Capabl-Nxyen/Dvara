import { after, NextResponse } from "next/server";
import { getCurrentUser, isDemoModeEnabled } from "@/lib/auth";
import { ensureDailyDemoReset, getNavCounts, runLazySweep } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { DEMO_PERSONAS } from "@/lib/types";

export async function GET() {
  await ensureDailyDemoReset();
  await runLazySweep().catch(() => {});
  const user = await getCurrentUser();
  const navCounts = await getNavCounts(user).catch(() => ({ requests: 0, bookings: 0, desk: 0, notices: 0 }));
  after(() => flushPendingNotices());
  return NextResponse.json({
    user,
    demoMode: isDemoModeEnabled(),
    navCounts,
    availableRoles: isDemoModeEnabled() ? Object.values(DEMO_PERSONAS) : [],
  });
}
