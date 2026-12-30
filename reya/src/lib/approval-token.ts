import crypto from "node:crypto";

export interface ApprovalTokenPayload {
  bookingId: string;
  facultyId: string;
  exp: number; // Unix ms
}

function getSecret(): string {
  return process.env.SESSION_SECRET || "slotlock-dev-demo-secret-change-in-production";
}

function sign(data: string): string {
  return crypto.createHmac("sha256", getSecret()).update(`approve:${data}`).digest("base64url");
}

/**
 * Create a signed, expiring passwordless faculty approval token.
 * Default TTL: 24 hours (clamped at booking hold expiry when available).
 */
export function createApprovalToken(
  bookingId: string,
  facultyId: string,
  expiresAtIso?: string | null,
  nowMs = Date.now()
): string {
  const defaultExp = nowMs + 24 * 60 * 60_000;
  const parsedExp = expiresAtIso ? new Date(expiresAtIso).getTime() : defaultExp;
  const exp = Number.isFinite(parsedExp) && parsedExp > nowMs ? parsedExp : nowMs + 30 * 60_000;
  const payload = Buffer.from(JSON.stringify({ bookingId, facultyId, exp })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

/**
 * Verify signature (timing-safe) and expiration of a faculty approval token.
 * Never mutates state — safe to call from GET preview handlers.
 */
export function verifyApprovalToken(
  token: string,
  nowMs = Date.now()
): { valid: true; payload: ApprovalTokenPayload } | { valid: false; reason: string } {
  const parts = token.split(".");
  if (parts.length !== 2) return { valid: false, reason: "Invalid approval link." };
  const [payloadB64, sig] = parts;
  if (!payloadB64 || !sig) return { valid: false, reason: "Invalid approval link." };

  const expected = sign(payloadB64);
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { valid: false, reason: "This approval link signature is not valid." };
  }

  let parsed: Partial<ApprovalTokenPayload>;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { valid: false, reason: "Could not read approval link." };
  }

  if (!parsed.bookingId || !parsed.facultyId || typeof parsed.exp !== "number") {
    return { valid: false, reason: "Incomplete approval link." };
  }
  if (nowMs > parsed.exp) {
    return { valid: false, reason: "This approval link has expired." };
  }

  return {
    valid: true,
    payload: {
      bookingId: parsed.bookingId,
      facultyId: parsed.facultyId,
      exp: parsed.exp,
    },
  };
}
