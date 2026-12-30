export const MAX_OPEN_REQUESTS = 2;
export const STRIKE_LIMIT = 3;
export const STRIKE_WINDOW_DAYS = 30;
export const SUSPENSION_DAYS = 7;

export interface ActiveStrikeTimestamp {
  createdAt: string;
  clearedAt: string | null;
}

/**
 * Pure guardrail evaluation: 3 uncleared strikes within 30 days triggers
 * a 7-day booking suspension counted from the 3rd most recent active strike.
 */
export function evaluateStrikes(
  strikes: ActiveStrikeTimestamp[],
  nowMs = Date.now()
): { activeCount: number; suspendedUntil: string | null; isSuspended: boolean } {
  const windowStart = nowMs - STRIKE_WINDOW_DAYS * 24 * 60 * 60_000;
  const active = strikes
    .filter((s) => !s.clearedAt && new Date(s.createdAt).getTime() >= windowStart)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  if (active.length < STRIKE_LIMIT) {
    return { activeCount: active.length, suspendedUntil: null, isSuspended: false };
  }

  // Suspension runs 7 days from the latest strike that brought the 30-day count to 3+
  // (active is sorted newest-first, so active[0] is the triggering 3rd/latest strike).
  const triggerMs = new Date(active[0].createdAt).getTime();
  const suspendedUntilMs = triggerMs + SUSPENSION_DAYS * 24 * 60 * 60_000;
  const isSuspended = suspendedUntilMs > nowMs;

  return {
    activeCount: active.length,
    suspendedUntil: isSuspended ? new Date(suspendedUntilMs).toISOString() : null,
    isSuspended,
  };
}
