import { NextResponse } from "next/server";
import { getBookingById } from "@/lib/booking-service";
import { buildBookingIcs } from "@/lib/ics";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const booking = await getBookingById(id);
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }
  const ics = buildBookingIcs(booking);
  const slug = booking.roomName.toLowerCase().replace(/\s+/g, "-");
  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="slotlock-${slug}.ics"`,
    },
  });
}
