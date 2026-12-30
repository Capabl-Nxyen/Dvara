import { NextResponse } from "next/server";
import { getRoomsRibbon } from "@/lib/booking-service";
import { getPgErrorCode } from "@/lib/db";
import { todayIstDate } from "@/lib/time";
import { dateQuerySchema } from "@/lib/validation";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const rawDate = searchParams.get("date") ?? todayIstDate();
    const parsed = dateQuerySchema.safeParse(rawDate);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid date. Use YYYY-MM-DD." }, { status: 400 });
    }
    const data = await getRoomsRibbon(parsed.data);
    return NextResponse.json(data);
  } catch (err) {
    const sqlstate = getPgErrorCode(err);
    console.error("[GET /api/rooms]", { sqlstate, error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load rooms.", sqlstate },
      { status: 500 }
    );
  }
}
