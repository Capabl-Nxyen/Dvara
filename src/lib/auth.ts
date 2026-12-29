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

function isValidRole(role: string): role is UserRole {
  return role === "student" || role === "faculty" || role === "security" || role === "admin";
}

function verify(token: string): UserRole | null {
  const [role, sig] = token.split(".");
  if (!role || !sig || !isValidRole(role)) return null;

  const expected = sign(role);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return role;
}

/** Strict check required for demo reset and demo login endpoints. */
export function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE === "true";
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
  return DEMO_USERS.student;
}

export { COOKIE_NAME };
