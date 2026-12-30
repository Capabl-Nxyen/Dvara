import { NextResponse } from "next/server";
import { createApprovalToken } from "@/lib/approval-token";
import { getCurrentUser } from "@/lib/auth";
import { getBookingById } from "@/lib/booking-service";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const user = await getCurrentUser();
  const booking = await getBookingById(id);
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }
  if (user.role === "student" && booking.userId !== user.id) {
    return NextResponse.json({ error: "You can only create a link for your own request." }, { status: 403 });
  }
  if (!booking.facultyId) {
    return NextResponse.json({ error: "No faculty in charge assigned." }, { status: 400 });
  }
  const token = createApprovalToken(booking.id, booking.facultyId, booking.holdExpiresAt);
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const url = `${origin.replace(/\/$/, "")}/approve/${encodeURIComponent(token)}`;
  return NextResponse.json({ url, expiresAt: booking.holdExpiresAt });
}
