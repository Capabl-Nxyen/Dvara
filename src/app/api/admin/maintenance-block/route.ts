import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createMaintenanceBlock, SlotLockError } from "@/lib/booking-service";
import { maintenanceBlockSchema } from "@/lib/validation";

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const body = await req.json();
    const parsed = maintenanceBlockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid maintenance block request." },
        { status: 400 }
      );
    }

    const result = await createMaintenanceBlock(user, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create maintenance block" },
      { status: 500 }
    );
  }
}
