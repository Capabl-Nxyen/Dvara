import { NextResponse } from "next/server";
import { getResourceAvailability, SlotLockError } from "@/lib/booking-service";
import { todayIstDate } from "@/lib/time";
import { dateQuerySchema } from "@/lib/validation";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(req.url);
    const rawDate = searchParams.get("date") ?? todayIstDate();
    const parsedDate = dateQuerySchema.safeParse(rawDate);
    if (!parsedDate.success) {
      return NextResponse.json({ error: "Invalid date format. Use YYYY-MM-DD." }, { status: 400 });
    }

    const data = await getResourceAvailability(id, parsedDate.data);
    return NextResponse.json(data);
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load availability" },
      { status: 500 }
    );
  }
}
