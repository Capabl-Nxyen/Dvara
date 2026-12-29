import { NextResponse } from "next/server";
import { getCurrentUser, isDemoModeEnabled } from "@/lib/auth";
import { DEMO_USERS } from "@/lib/types";

export async function GET() {
  const user = await getCurrentUser();
  return NextResponse.json({
    user,
    demoMode: isDemoModeEnabled(),
    availableRoles: isDemoModeEnabled() ? Object.values(DEMO_USERS) : [],
  });
}
