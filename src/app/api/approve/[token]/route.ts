import { after, NextResponse } from "next/server";
import { verifyApprovalToken } from "@/lib/approval-token";
import { decideFacultyRequest, getBookingById, SlotLockError } from "@/lib/booking-service";
import { flushPendingNotices } from "@/lib/notices";
import { facultyDecisionSchema } from "@/lib/validation";

/**
 * GET /api/approve/[token] — read-only preview of a signed faculty approval link.
 * NEVER approves on open (safe against WhatsApp / Slack / email link-preview bots).
 */
export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const verified = verifyApprovalToken(token);
  if (!verified.valid) {
    return NextResponse.json({ error: verified.reason }, { status: 400 });
  }

  const booking = await getBookingById(verified.payload.bookingId);
  if (!booking || booking.facultyId !== verified.payload.facultyId) {
    return NextResponse.json({ error: "This request was not found or has changed." }, { status: 404 });
  }

  return NextResponse.json({
    booking: {
      id: booking.id,
      roomName: booking.roomName,
      roomLocation: booking.roomLocation,
      startsAt: booking.startsAt,
      endsAt: booking.endsAt,
      purpose: booking.purpose,
      userName: booking.userName,
      rollNo: booking.rollNo,
      department: booking.department,
      facultyName: booking.facultyName,
      avNeeded: booking.avNeeded,
      costEstimateInr: booking.costEstimateInr,
      status: booking.status,
      holdExpiresAt: booking.holdExpiresAt,
      decisionReason: booking.decisionReason,
    },
    expiresAt: new Date(verified.payload.exp).toISOString(),
  });
}

/** POST /api/approve/[token] — explicit human click to Approve or Reject without logging in. */
export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const verified = verifyApprovalToken(token);
    if (!verified.valid) {
      return NextResponse.json({ error: verified.reason }, { status: 400 });
    }

    const parsed = facultyDecisionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid decision." },
        { status: 400 }
      );
    }

    const existing = await getBookingById(verified.payload.bookingId);
    if (!existing || existing.facultyId !== verified.payload.facultyId) {
      return NextResponse.json({ error: "Request not found." }, { status: 404 });
    }

    // Re-check state: a second POST on an already-handled request is harmless and idempotent
    if (existing.status !== "held") {
      return NextResponse.json({
        alreadyDecided: true,
        booking: {
          id: existing.id,
          roomName: existing.roomName,
          startsAt: existing.startsAt,
          endsAt: existing.endsAt,
          purpose: existing.purpose,
          status: existing.status,
          decisionReason: existing.decisionReason,
        },
      });
    }

    const actor = {
      id: verified.payload.facultyId,
      email: existing.facultyEmail ?? "faculty@example.org",
      fullName: existing.facultyName ?? "Faculty in charge",
      rollNo: null,
      role: "faculty" as const,
      department: existing.department,
    };

    const updated = await decideFacultyRequest(
      actor,
      existing.id,
      parsed.data.decision,
      parsed.data.reason,
      { viaSignedLink: true }
    );
    after(() => flushPendingNotices());
    return NextResponse.json({
      alreadyDecided: false,
      booking: {
        id: updated.id,
        roomName: updated.roomName,
        startsAt: updated.startsAt,
        endsAt: updated.endsAt,
        purpose: updated.purpose,
        status: updated.status,
        decisionReason: updated.decisionReason,
      },
    });
  } catch (err) {
    if (err instanceof SlotLockError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save decision." },
      { status: 500 }
    );
  }
}
