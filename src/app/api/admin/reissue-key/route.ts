import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { reissueKeyCode, SlotLockError } from "@/lib/booking-service";

const schema = z.object({ bookingId: z.string().uuid() });

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
    }
    const booking = await reissueKeyCode(user, parsed.data.bookingId);
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reissue code." },
      { status: 500 }
    );
  }
}
