import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { clearStrike, SlotLockError } from "@/lib/booking-service";
import { clearStrikeSchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = clearStrikeSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid strike clear request." },
        { status: 400 }
      );
    }
    const strike = await clearStrike(user, parsed.data.strikeId, parsed.data.reason);
    return NextResponse.json({ strike });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to clear strike." },
      { status: 500 }
    );
  }
}
