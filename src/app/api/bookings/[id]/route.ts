import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getBookingById } from "@/lib/booking-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const user = await getCurrentUser();
  const booking = await getBookingById(id);
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }
  // Nudge links require faculty login when viewing another user's pending request
  if (user.role === "faculty" && booking.facultyId !== user.id) {
    return NextResponse.json({ error: "This request does not name you as faculty in charge." }, { status: 403 });
  }
  return NextResponse.json({ booking });
}
