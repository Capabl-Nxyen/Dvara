import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createRoomRequest, listBookings, SlotLockError } from "@/lib/booking-service";
import { getPgErrorCode } from "@/lib/db";
import { flushPendingNotices } from "@/lib/notices";
import type { BookingStatus } from "@/lib/types";
import { createRoomRequestSchema, dateQuerySchema } from "@/lib/validation";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    const { searchParams } = new URL(req.url);
    const mine = searchParams.get("mine") === "true";
    const facultyInbox = searchParams.get("facultyInbox") === "true";
    const deskOnly = searchParams.get("desk") === "true";
    const includeAll = searchParams.get("includeAll") === "true";
    const statusParam = searchParams.get("status") as BookingStatus | null;
    const rawDate = searchParams.get("date");

    if (facultyInbox && user.role !== "faculty" && user.role !== "admin") {
      return NextResponse.json({ error: "Switch to Faculty in charge to review requests." }, { status: 403 });
    }
    if (deskOnly && user.role !== "security" && user.role !== "admin") {
      return NextResponse.json({ error: "Switch to Security desk to view handovers." }, { status: 403 });
    }

    let dateIst: string | undefined;
    if (rawDate) {
      const parsed = dateQuerySchema.safeParse(rawDate);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid date format." }, { status: 400 });
      }
      dateIst = parsed.data;
    }

    const bookings = await listBookings({
      userId: mine ? user.id : undefined,
      // Faculty sees ONLY requests naming them; admin can inspect all pending requests
      facultyId: facultyInbox && user.role === "faculty" ? user.id : undefined,
      deskOnly,
      status: statusParam ?? (facultyInbox ? "held" : undefined),
      includeAll: includeAll || mine,
      dateIst,
      limit: 100,
    });

    return NextResponse.json({ bookings });
  } catch (err) {
    const sqlstate = getPgErrorCode(err);
    console.error("[GET /api/bookings]", { sqlstate, error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load bookings.", sqlstate },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const parsed = createRoomRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid request payload." },
        { status: 400 }
      );
    }

    const result = await createRoomRequest(user, parsed.data);
    after(() => flushPendingNotices());
    return NextResponse.json(result, { status: result.idempotentReplay ? 200 : 201 });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to request room." },
      { status: 500 }
    );
  }
}
