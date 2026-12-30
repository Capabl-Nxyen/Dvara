import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createMaintenanceBlock, SlotLockError } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { maintenanceBlockSchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = maintenanceBlockSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid maintenance block." },
        { status: 400 }
      );
    }
    const result = await createMaintenanceBlock(user, parsed.data);
    after(() => flushPendingNotices());
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to block room." },
      { status: 500 }
    );
  }
}
