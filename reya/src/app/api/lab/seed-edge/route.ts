import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser, isDemoModeEnabled } from "@/lib/auth";
import { seedLabScenario } from "@/lib/booking-service";

const schema = z.object({
  scenario: z.enum(["expired_hold", "no_show_ready", "key_custody_ready"]),
});

export async function POST(req: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Disabled outside demo mode." }, { status: 403 });
  }
  try {
    const user = await getCurrentUser();
    const parsed = schema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid scenario." }, { status: 400 });
    }
    const booking = await seedLabScenario(user, parsed.data.scenario);
    return NextResponse.json({ booking }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to seed lab scenario." },
      { status: 500 }
    );
  }
}
