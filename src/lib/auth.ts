import crypto from "node:crypto";
import { cookies } from "next/headers";
import { DEMO_USERS, type SessionUser, type UserRole } from "./types";

const COOKIE_NAME = "slotlock_session";

function getSecret(): string {
  return process.env.SESSION_SECRET || "slotlock-dev-demo-secret-change-in-production";
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function verify(token: string): UserRole | null {
  const [role, sig] = token.split(".");
  if (!role || !sig) return null;
  if (role !== "student" && role !== "club_rep" && role !== "admin") return null;

  const expected = sign(role);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return role;
}

export function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE !== "false";
}

export function encodeSessionCookie(role: UserRole): string {
  return `${role}.${sign(role)}`;
}

export async function getCurrentUser(): Promise<SessionUser> {
  const jar = await cookies();
  const raw = jar.get(COOKIE_NAME)?.value;
  if (raw) {
    const role = verify(raw);
    if (role) return DEMO_USERS[role];
  }
  // In hackathon demo mode, default smoothly to the sample Student persona
  // so judges can interact immediately without a sign-up wall.
  return DEMO_USERS.student;
}

export { COOKIE_NAME };
