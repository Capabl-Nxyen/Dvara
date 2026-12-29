import { NextResponse } from "next/server";
import { getCurrentUser, isDemoModeEnabled } from "@/lib/auth";
import { ensureDailyDemoReset, getNavCounts } from "@/lib/booking-service";
import { DEMO_PERSONAS } from "@/lib/types";

export async function GET() {
  await ensureDailyDemoReset();
  const user = await getCurrentUser();
  const navCounts = await getNavCounts(user).catch(() => ({ requests: 0, bookings: 0, desk: 0 }));
  return NextResponse.json({
    user,
    demoMode: isDemoModeEnabled(),
    navCounts,
    availableRoles: isDemoModeEnabled() ? Object.values(DEMO_PERSONAS) : [],
  });
}
