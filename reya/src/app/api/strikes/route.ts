import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getStudentStanding, listAllStrikes } from "@/lib/booking-service";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (user.role === "admin") {
      const strikes = await listAllStrikes();
      return NextResponse.json({ strikes });
    }
    const standing = await getStudentStanding(user.id);
    return NextResponse.json({ standing });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load strikes." },
      { status: 500 }
    );
  }
}
