import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { createBooking, listBookings, SlotLockError } from "@/lib/booking-service";
import { createBookingSchema, dateQuerySchema } from "@/lib/validation";

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser();
    const { searchParams } = new URL(req.url);
    const mine = searchParams.get("mine") === "true";
    const includeInactive = searchParams.get("includeInactive") === "true";
    const resourceId = searchParams.get("resourceId") ?? undefined;
    const rawDate = searchParams.get("date");

    let dateIst: string | undefined;
    if (rawDate) {
      const parsed = dateQuerySchema.safeParse(rawDate);
      if (!parsed.success) {
        return NextResponse.json({ error: "Invalid date format. Use YYYY-MM-DD." }, { status: 400 });
      }
      dateIst = parsed.data;
    }

    const bookings = await listBookings({
      userId: mine ? user.id : undefined,
      resourceId,
      dateIst,
      includeInactive,
      limit: 80,
    });

    return NextResponse.json({ bookings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load bookings" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const body = await req.json();
    const parsed = createBookingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid booking payload." },
        { status: 400 }
      );
    }

    const result = await createBooking(user, parsed.data);
    return NextResponse.json(result, { status: result.idempotentReplay ? 200 : 201 });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create booking" },
      { status: 500 }
    );
  }
}
