import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { decideFacultyRequest, SlotLockError } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { facultyDecisionSchema } from "@/lib/validation";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const parsed = facultyDecisionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid decision." },
        { status: 400 }
      );
    }
    const booking = await decideFacultyRequest(user, id, parsed.data.decision, parsed.data.reason);
    after(() => flushPendingNotices());
    return NextResponse.json({ booking });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save decision." },
      { status: 500 }
    );
  }
}
