import { NextResponse } from "next/server";
import { getCurrentUser, isDemoModeEnabled } from "@/lib/auth";
import { resetDemoData } from "@/lib/booking-service";

export async function POST() {
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { error: "Demo data reset is disabled when DEMO_MODE=false." },
      { status: 403 }
    );
  }

  try {
    const user = await getCurrentUser();
    const result = await resetDemoData(user);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset demo data" },
      { status: 500 }
    );
  }
}
