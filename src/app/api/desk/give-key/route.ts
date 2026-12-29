import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { giveKeyWithCode, SlotLockError } from "@/lib/booking-service";
import { giveKeySchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = giveKeySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Enter the 6-digit code." },
        { status: 400 }
      );
    }
    const booking = await giveKeyWithCode(user, parsed.data.bookingId, parsed.data.code);
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to give key." },
      { status: 500 }
    );
  }
}
