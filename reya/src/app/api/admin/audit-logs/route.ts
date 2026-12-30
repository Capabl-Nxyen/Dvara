import { NextResponse } from "next/server";
import { listAuditLogs } from "@/lib/booking-service";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const limit = Math.min(100, Math.max(5, Number(searchParams.get("limit") ?? 30) || 30));
    const logs = await listAuditLogs(limit);
    return NextResponse.json({ logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load audit logs" },
      { status: 500 }
    );
  }
}
