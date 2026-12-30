import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { cancelBooking, SlotLockError } from "@/lib/booking-service";

const cancelSchema = z.object({
  targetStatus: z.literal("cancelled"),
  reason: z.string().trim().max(200).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const parsed = cancelSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Use /decision for approvals or /desk/* for key handovers." },
        { status: 400 }
      );
    }
    const booking = await cancelBooking(user, id, parsed.data.reason);
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to cancel booking." },
      { status: 500 }
    );
  }
}
