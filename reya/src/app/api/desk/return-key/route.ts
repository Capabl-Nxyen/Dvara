import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { returnKey, SlotLockError } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { returnKeySchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = returnKeySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid return payload." },
        { status: 400 }
      );
    }
    const result = await returnKey(user, parsed.data.bookingId, parsed.data.condition, parsed.data.note);
    after(() => flushPendingNotices());
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to record return." },
      { status: 500 }
    );
  }
}
