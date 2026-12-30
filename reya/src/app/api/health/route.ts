import { NextResponse } from "next/server";
import { query } from "@/lib/db";

export async function GET() {
  try {
    const res = await query<{ ok: number; has_gist: boolean }>(
      `SELECT 1 AS ok, EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'btree_gist') AS has_gist`
    );
    return NextResponse.json({
      status: "ok",
      database: "connected",
      btreeGistEnabled: Boolean(res.rows[0]?.has_gist),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      {
        status: "error",
        database: "disconnected",
        error: err instanceof Error ? err.message : "Database health check failed",
      },
      { status: 503 }
    );
  }
}
