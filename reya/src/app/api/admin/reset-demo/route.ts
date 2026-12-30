import { NextResponse } from "next/server";
import { getCurrentUser, isDemoModeEnabled } from "@/lib/auth";
import { resetDemoData } from "@/lib/booking-service";

export async function POST() {
  // Strictly requires DEMO_MODE === 'true' AND an admin session
  if (!isDemoModeEnabled()) {
    return NextResponse.json(
      { error: "Demo reset requires DEMO_MODE=true." },
      { status: 403 }
    );
  }
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return NextResponse.json(
      { error: "Admin session required to reset demo data." },
      { status: 403 }
    );
  }
  try {
    const result = await resetDemoData(user);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset demo data." },
      { status: 500 }
    );
  }
}
