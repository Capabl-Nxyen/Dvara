import { NextResponse } from "next/server";
import { COOKIE_NAME, encodeSessionCookie, isDemoModeEnabled } from "@/lib/auth";
import { DEMO_USERS } from "@/lib/types";
import { demoLoginSchema } from "@/lib/validation";

export async function POST(req: Request) {
  if (!isDemoModeEnabled()) {
    return NextResponse.json({ error: "Demo role switching is disabled." }, { status: 403 });
  }

  try {
    const body = await req.json();
    const parsed = demoLoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid role." }, { status: 400 });
    }

    const user = DEMO_USERS[parsed.data.role];
    const res = NextResponse.json({ user });
    res.cookies.set(COOKIE_NAME, encodeSessionCookie(parsed.data.role), {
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
