import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { recordNudge, SlotLockError } from "@/lib/booking-service";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const booking = await recordNudge(user, id);
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record nudge." },
      { status: 500 }
    );
  }
}
