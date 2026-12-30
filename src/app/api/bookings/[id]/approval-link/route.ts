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
  if (user.role !== "faculty" && user.role !== "admin") {
    return NextResponse.json(
      { error: "Only the named faculty member or admin can access a signed approval link." },
      { status: 403 }
    );
  }
  if (user.role === "faculty" && booking.facultyId !== user.id) {
    return NextResponse.json(
      { error: "This request does not name you as faculty in charge." },
      { status: 403 }
    );
  }
  if (!booking.facultyId) {
    return NextResponse.json({ error: "No faculty in charge assigned." }, { status: 400 });
  }
  const token = createApprovalToken(booking.id, booking.facultyId, booking.holdExpiresAt);
  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
  const url = `${origin.replace(/\/$/, "")}/approve/${encodeURIComponent(token)}`;
  return NextResponse.json({ url, expiresAt: booking.holdExpiresAt });
}
