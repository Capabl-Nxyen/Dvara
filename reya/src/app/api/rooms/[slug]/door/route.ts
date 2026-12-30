import { NextResponse } from "next/server";
import { getDoorSign } from "@/lib/booking-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const data = await getDoorSign(slug);
    if (!data) {
      return NextResponse.json({ error: "Room not found." }, { status: 404 });
    }
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load door sign." },
      { status: 500 }
    );
  }
}
