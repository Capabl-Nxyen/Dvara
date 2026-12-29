import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { sweepExpiredHolds } from "@/lib/booking-service";

export async function POST() {
  try {
    const user = await getCurrentUser();
    const result = await sweepExpiredHolds(user);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Hold sweep failed" },
      { status: 500 }
    );
  }
}
