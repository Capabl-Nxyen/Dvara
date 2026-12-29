import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { moveBookingToRoomAsAdmin, SlotLockError } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { adminMoveBookingSchema } from "@/lib/validation";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const parsed = adminMoveBookingSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Select a destination room and enter a reason." },
        { status: 400 }
      );
    }

    const booking = await moveBookingToRoomAsAdmin(
      user,
      id,
      parsed.data.targetRoomId,
      parsed.data.reason
    );
    after(() => flushPendingNotices());
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to move booking." },
      { status: 500 }
    );
  }
}
