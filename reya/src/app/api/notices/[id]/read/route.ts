import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { countUnreadNotices, markNoticeRead } from "@/lib/notices";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await getCurrentUser();
    const { id } = await context.params;
    const notice = await markNoticeRead(user.id, id);
    if (!notice) {
      return NextResponse.json({ error: "Notice not found." }, { status: 404 });
    }
    const unreadCount = await countUnreadNotices(user.id);
    return NextResponse.json({ notice, unreadCount });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to mark notice read." },
      { status: 500 }
    );
  }
}
