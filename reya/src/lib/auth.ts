import crypto from "node:crypto";
import { cookies } from "next/headers";
import { DEMO_PERSONAS, DEMO_USERS, type DemoPersonaKey, type SessionUser } from "./types";

const COOKIE_NAME = "slotlock_session";

function getSecret(): string {
  return process.env.SESSION_SECRET || "slotlock-dev-demo-secret-change-in-production";
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function isValidPersona(key: string): key is DemoPersonaKey {
  return (
    key === "student" ||
    key === "faculty" ||
    key === "faculty2" ||
    key === "security" ||
    key === "admin"
  );
}

function verify(token: string): DemoPersonaKey | null {
  const [key, sig] = token.split(".");
  if (!key || !sig || !isValidPersona(key)) return null;

  const expected = sign(key);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return key;
}

/** Strict check required for demo reset and demo login endpoints. */
export function isDemoModeEnabled(): boolean {
  return process.env.DEMO_MODE === "true";
}

export function encodeSessionCookie(personaKey: DemoPersonaKey): string {
  return `${personaKey}.${sign(personaKey)}`;
}

export async function getCurrentUser(): Promise<SessionUser> {
  const jar = await cookies();
  const raw = jar.get(COOKIE_NAME)?.value;
  if (raw) {
    const key = verify(raw);
    if (key) return DEMO_PERSONAS[key];
  }
  return DEMO_USERS.student;
}

export { COOKIE_NAME };
