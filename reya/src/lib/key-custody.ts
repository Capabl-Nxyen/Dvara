import crypto from "node:crypto";

export const KEY_WINDOW_BEFORE_START_MS = 15 * 60_000; // 15 min before start
export const KEY_WINDOW_AFTER_START_MS = 20 * 60_000;  // 20 min after start
export const KEY_OVERDUE_AFTER_END_MS = 15 * 60_000;   // 15 min after end
export const MAX_WRONG_KEY_ATTEMPTS = 5;

/** Generate a cryptographically random 6-digit numeric key code (100000–999999). */
export function generateKeyCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function getKeyValidityWindow(startsAtIso: string): {
  validFrom: string;
  validUntil: string;
} {
  const startMs = new Date(startsAtIso).getTime();
  return {
    validFrom: new Date(startMs - KEY_WINDOW_BEFORE_START_MS).toISOString(),
    validUntil: new Date(startMs + KEY_WINDOW_AFTER_START_MS).toISOString(),
  };
}

export type KeyWindowState = "too_early" | "open" | "expired";

export function evaluateKeyWindow(
  validFromIso: string,
  validUntilIso: string,
  nowMs = Date.now()
): KeyWindowState {
  const fromMs = new Date(validFromIso).getTime();
  const untilMs = new Date(validUntilIso).getTime();
  if (nowMs < fromMs) return "too_early";
  if (nowMs > untilMs) return "expired";
  return "open";
}

export function isKeyOverdue(
  status: string,
  endsAtIso: string,
  nowMs = Date.now()
): boolean {
  if (status !== "key_out") return false;
  return nowMs > new Date(endsAtIso).getTime() + KEY_OVERDUE_AFTER_END_MS;
}

/**
 * Hold expiry formula:
 *   min(start, max(requested + 30 min, min(requested + 24 h, start - 2 h)))
 * Handles far-future requests (24h cap), mid-term requests (2h before start),
 * and short-notice requests (<2h: 30m grace clamped to start time).
 */
export function getApprovalExpiryIso(startsAtIso: string, nowMs = Date.now()): string {
  const startMs = new Date(startsAtIso).getTime();
  const thirtyMin = nowMs + 30 * 60_000;
  const twentyFourHours = nowMs + 24 * 60 * 60_000;
  const twoHoursBeforeStart = startMs - 2 * 60 * 60_000;
  return new Date(Math.min(startMs, Math.max(thirtyMin, Math.min(twentyFourHours, twoHoursBeforeStart)))).toISOString();
}
