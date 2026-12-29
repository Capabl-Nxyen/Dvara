import { NextResponse } from "next/server";
import { COOKIE_NAME, encodeSessionCookie, isDemoModeEnabled } from "@/lib/auth";
import { DEMO_PERSONAS, type DemoPersonaKey } from "@/lib/types";
import { demoLoginSchema } from "@/lib/validation";

export async function POST(req: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Demo role switching is disabled." }, { status: 403 });
  }
  try {
    const parsed = demoLoginSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid persona." }, { status: 400 });
    }
    const key: DemoPersonaKey = parsed.data.personaKey ?? (parsed.data.role as DemoPersonaKey);
    const user = DEMO_PERSONAS[key];
    const res = NextResponse.json({ user });
    res.cookies.set(COOKIE_NAME, encodeSessionCookie(key), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Malformed request body." }, { status: 400 });
  }
}
