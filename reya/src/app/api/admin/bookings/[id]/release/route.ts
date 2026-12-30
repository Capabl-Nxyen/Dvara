import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { releaseBookingAsAdmin, SlotLockError } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { adminReleaseBookingSchema } from "@/lib/validation";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const parsed = adminReleaseBookingSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter a reason to release this booking." },
        { status: 400 }
      );
    }

    const booking = await releaseBookingAsAdmin(user, id, parsed.data.reason);
    after(() => flushPendingNotices());
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to release booking." },
      { status: 500 }
    );
  }
}
