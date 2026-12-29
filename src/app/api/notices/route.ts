import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { ensureDailyDemoReset, runLazySweep } from "@/lib/booking-service";
import { getPgErrorCode } from "@/lib/db";
import { countUnreadNotices, flushPendingNotices, listNoticesForUser, markAllNoticesRead } from "@/lib/notices";

export async function GET() {
  try {
    await ensureDailyDemoReset();
    await runLazySweep().catch(() => {});
    const user = await getCurrentUser();
    const [notices, unreadCount] = await Promise.all([
      listNoticesForUser(user.id, 60),
      countUnreadNotices(user.id),
    ]);
    after(() => flushPendingNotices());
    return NextResponse.json({ notices, unreadCount });
  } catch (err) {
    const sqlstate = getPgErrorCode(err);
    console.error("[GET /api/notices]", { sqlstate, error: err instanceof Error ? err.message : String(err) });
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load notices.", sqlstate },
      { status: 500 }
    );
  }
}

export async function POST() {
  try {
    const user = await getCurrentUser();
    const marked = await markAllNoticesRead(user.id);
    return NextResponse.json({ marked, unreadCount: 0 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update notices." },
      { status: 500 }
    );
  }
}
