import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { SlotLockError, transitionBooking } from "@/lib/booking-service";
import { transitionBookingSchema } from "@/lib/validation";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const body = await req.json();
    const parsed = transitionBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid transition request." },
        { status: 400 }
      );
    }

    const booking = await transitionBooking(user, id, parsed.data.targetStatus, parsed.data.reason);
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to transition booking" },
      { status: 500 }
    );
  }
}
