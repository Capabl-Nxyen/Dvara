import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { estimateBookingCost, RATES } from "../src/lib/cost.ts";
import { evaluateStrikes } from "../src/lib/guardrails.ts";
import {
  evaluateKeyWindow,
  getApprovalExpiryIso,
  getKeyValidityWindow,
  isKeyOverdue,
} from "../src/lib/key-custody.ts";
import {
  ALLOWED_TRANSITIONS,
  canTransition,
  isBlockingStatus,
} from "../src/lib/state-machine.ts";
import {
  buildNoticePayload,
  containsKeyCode,
  formatNoticeText,
  noticeTargetPath,
  sanitizeNoticeText,
} from "../src/lib/notice-templates.ts";
import { isRetryableReadQuery } from "../src/lib/db.ts";
import { createApprovalToken, verifyApprovalToken } from "../src/lib/approval-token.ts";

describe("Cost estimator (pure)", () => {
  it("charges 0 on working day before 5 pm IST", () => {
    const res = estimateBookingCost("2026-12-30T10:00:00+05:30", "2026-12-30T16:00:00+05:30", true);
    assert.equal(res.totalInr, 0);
    assert.equal(res.afterFiveHours, 0);
  });

  it("charges hours after 5 pm on working days (no AV)", () => {
    // Wed 30 Dec 2026, 4 pm - 7 pm IST -> 2 hrs after 5 pm
    const res = estimateBookingCost("2026-12-30T16:00:00+05:30", "2026-12-30T19:00:00+05:30", false);
    assert.equal(res.afterFiveHours, 2);
    assert.equal(res.attenderCharge, 2 * RATES.weekdayAttenderPerHour);
    assert.equal(res.avCharge, 0);
    assert.equal(res.totalInr, 434);
  });

  it("adds Rs 317/hr for AV after 5 pm on working days", () => {
    const res = estimateBookingCost("2026-12-30T17:00:00+05:30", "2026-12-30T19:00:00+05:30", true);
    assert.equal(res.attenderCharge, 434);
    assert.equal(res.avCharge, 634);
    assert.equal(res.totalInr, 1068);
  });

  it("charges flat weekend daily rate + AV on Saturday", () => {
    // Sat 2 Jan 2027
    const resNoAv = estimateBookingCost("2027-01-02T10:00:00+05:30", "2027-01-02T14:00:00+05:30", false);
    assert.equal(resNoAv.isWeekend, true);
    assert.equal(resNoAv.totalInr, 1736);

    const resAv = estimateBookingCost("2027-01-02T10:00:00+05:30", "2027-01-02T14:00:00+05:30", true);
    assert.equal(resAv.totalInr, 1736 + 2536);
  });

  it("handles Sunday rate cleanly", () => {
    // Sun 3 Jan 2027
    const res = estimateBookingCost("2027-01-03T09:00:00+05:30", "2027-01-03T12:00:00+05:30", false);
    assert.equal(res.totalInr, 1736);
  });
});

describe("State machine", () => {
  it("contains only the 10 exact allowed moves", () => {
    assert.equal(ALLOWED_TRANSITIONS.length, 10);
  });

  it("allows valid actor transitions", () => {
    assert.equal(canTransition("held", "confirmed", "faculty").allowed, true);
    assert.equal(canTransition("held", "rejected", "faculty").allowed, true);
    assert.equal(canTransition("held", "expired", "system").allowed, true);
    assert.equal(canTransition("held", "cancelled", "student").allowed, true);
    assert.equal(canTransition("held", "displaced", "admin").allowed, true);
    assert.equal(canTransition("confirmed", "key_out", "security").allowed, true);
    assert.equal(canTransition("confirmed", "no_show", "system").allowed, true);
    assert.equal(canTransition("confirmed", "cancelled", "student").allowed, true);
    assert.equal(canTransition("confirmed", "displaced", "admin").allowed, true);
    assert.equal(canTransition("key_out", "returned", "security").allowed, true);
  });

  it("blocks unauthorized roles and illegal transitions", () => {
    assert.equal(canTransition("held", "confirmed", "student").allowed, false);
    assert.equal(canTransition("held", "key_out", "security").allowed, false);
    assert.equal(canTransition("held", "displaced", "student").allowed, false);
    assert.equal(canTransition("held", "displaced", "faculty").allowed, false);
    assert.equal(canTransition("returned", "key_out", "admin").allowed, false);
    assert.equal(canTransition("confirmed", "displaced", "faculty").allowed, false);
  });

  it("marks only held, confirmed, key_out, and maintenance as blocking", () => {
    assert.equal(isBlockingStatus("held"), true);
    assert.equal(isBlockingStatus("confirmed"), true);
    assert.equal(isBlockingStatus("key_out"), true);
    assert.equal(isBlockingStatus("maintenance"), true);
    assert.equal(isBlockingStatus("returned"), false);
    assert.equal(isBlockingStatus("rejected"), false);
    assert.equal(isBlockingStatus("expired"), false);
    assert.equal(isBlockingStatus("cancelled"), false);
    assert.equal(isBlockingStatus("no_show"), false);
    assert.equal(isBlockingStatus("displaced"), false);
  });
});

describe("Key custody windows & approval expiry", () => {
  it("opens 15 min before start and closes 20 min after start", () => {
    const start = "2027-01-10T18:00:00+05:30";
    const { validFrom, validUntil } = getKeyValidityWindow(start);
    const startMs = new Date(start).getTime();

    assert.equal(evaluateKeyWindow(validFrom, validUntil, startMs - 16 * 60_000), "too_early");
    assert.equal(evaluateKeyWindow(validFrom, validUntil, startMs - 15 * 60_000), "open");
    assert.equal(evaluateKeyWindow(validFrom, validUntil, startMs + 20 * 60_000), "open");
    assert.equal(evaluateKeyWindow(validFrom, validUntil, startMs + 21 * 60_000), "expired");
  });

  it("marks key_out overdue 15 min after end", () => {
    const end = "2027-01-10T19:00:00+05:30";
    const endMs = new Date(end).getTime();
    assert.equal(isKeyOverdue("key_out", end, endMs + 14 * 60_000), false);
    assert.equal(isKeyOverdue("key_out", end, endMs + 16 * 60_000), true);
    assert.equal(isKeyOverdue("returned", end, endMs + 60 * 60_000), false);
  });

  it("clamps hold expiry for 3 days, 5 h, 1 h, and 20 min starts", () => {
    const now = Date.parse("2027-01-10T10:00:00+05:30");
    const min = 60_000;
    const hr = 3_600_000;

    // Starts in 3 days (72h) -> now + 24h
    assert.equal(
      getApprovalExpiryIso(new Date(now + 72 * hr).toISOString(), now),
      new Date(now + 24 * hr).toISOString()
    );

    // Starts in 5h -> start - 2h = now + 3h
    assert.equal(
      getApprovalExpiryIso(new Date(now + 5 * hr).toISOString(), now),
      new Date(now + 3 * hr).toISOString()
    );

    // Starts in 1h -> max(now+30m, start-2h) = now + 30m
    assert.equal(
      getApprovalExpiryIso(new Date(now + 1 * hr).toISOString(), now),
      new Date(now + 30 * min).toISOString()
    );

    // Starts in 20m -> min(start, now+30m) = start (now + 20m)
    assert.equal(
      getApprovalExpiryIso(new Date(now + 20 * min).toISOString(), now),
      new Date(now + 20 * min).toISOString()
    );
  });
});

describe("Strike guardrails", () => {
  it("suspends for 7 days after 3 active strikes within 30 days", () => {
    const now = Date.parse("2027-01-15T12:00:00Z");
    const day = 86_400_000;
    const res = evaluateStrikes(
      [
        { createdAt: new Date(now - 2 * day).toISOString(), clearedAt: null },
        { createdAt: new Date(now - 5 * day).toISOString(), clearedAt: null },
        { createdAt: new Date(now - 4 * day).toISOString(), clearedAt: null },
      ],
      now
    );
    assert.equal(res.activeCount, 3);
    assert.equal(res.isSuspended, true);
    // Latest (3rd) strike was at now - 2d -> lifts at now + 5d (7 full days after the 3rd strike)
    assert.equal(res.suspendedUntil, new Date(now - 2 * day + 7 * day).toISOString());
  });

  it("ignores cleared strikes and strikes older than 30 days", () => {
    const now = Date.parse("2027-01-15T12:00:00Z");
    const day = 86_400_000;
    const res = evaluateStrikes(
      [
        { createdAt: new Date(now - 2 * day).toISOString(), clearedAt: null },
        { createdAt: new Date(now - 4 * day).toISOString(), clearedAt: new Date(now - 1 * day).toISOString() },
        { createdAt: new Date(now - 35 * day).toISOString(), clearedAt: null },
      ],
      now
    );
    assert.equal(res.activeCount, 1);
    assert.equal(res.isSuspended, false);
  });
});

describe("Notice safety & payload formatting", () => {
  it("never puts a 6-digit key code in any notice text", () => {
    const kinds = [
      "request_made",
      "approved",
      "rejected",
      "expired",
      "released",
      "moved",
      "strike_added",
      "key_overdue",
    ];
    for (const kind of kinds) {
      const text = formatNoticeText(kind, {
        roomName: "LH-3",
        newRoomName: "LH-5",
        when: "6:00–7:00 pm",
        purpose: "Club briefing",
        reason: "Projector fault",
        studentName: "Aarav",
      });
      assert.equal(containsKeyCode(text), false, `Notice "${kind}" leaked a 6-digit code: ${text}`);
    }
    const sanitized = sanitizeNoticeText("Key code 482715 should never appear");
    assert.equal(containsKeyCode(sanitized), false);
    assert.ok(sanitized.includes("[redacted]"));
  });

  it("includes both text and content fields for Slack/Discord webhooks", () => {
    const payload = buildNoticePayload({
      id: "n-1",
      kind: "approved",
      bookingId: "b-1",
      text: "Approved: LH-3 (6:00–7:00 pm). Code 912345 redacted.",
      createdAt: "2027-01-10T10:00:00.000Z",
    });
    assert.equal(payload.text, payload.content);
    assert.equal(containsKeyCode(payload.text), false);
    assert.equal(noticeTargetPath("request_made", "b-1"), "/requests?focus=b-1");
    assert.equal(noticeTargetPath("moved", "b-1"), "/bookings?focus=b-1");
  });
});

describe("Transient DB retry safety", () => {
  it("retries only pure SELECT/WITH reads and never mutating SQL", () => {
    assert.equal(isRetryableReadQuery("SELECT * FROM resources"), true);
    assert.equal(isRetryableReadQuery("  select id from bookings where id = $1"), true);
    assert.equal(isRetryableReadQuery("WITH x AS (SELECT 1) SELECT * FROM x"), true);
    assert.equal(isRetryableReadQuery("INSERT INTO bookings (purpose) VALUES ('x')"), false);
    assert.equal(isRetryableReadQuery("UPDATE notices SET sent_at = now() WHERE id = $1"), false);
    assert.equal(isRetryableReadQuery("DELETE FROM bookings"), false);
    assert.equal(isRetryableReadQuery("WITH d AS (DELETE FROM bookings RETURNING id) SELECT * FROM d"), false);
  });
});

describe("Signed passwordless approval tokens", () => {
  it("verifies valid tokens and rejects tampered or expired tokens", () => {
    const now = Date.parse("2027-01-10T10:00:00Z");
    const expiresIso = new Date(now + 3_600_000).toISOString();
    const token = createApprovalToken("b-123", "f-456", expiresIso, now);

    const ok = verifyApprovalToken(token, now + 10_000);
    assert.equal(ok.valid, true);
    if (ok.valid) {
      assert.equal(ok.payload.bookingId, "b-123");
      assert.equal(ok.payload.facultyId, "f-456");
    }

    const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
    assert.equal(verifyApprovalToken(tampered, now + 10_000).valid, false);

    const expired = verifyApprovalToken(token, now + 2 * 3_600_000);
    assert.equal(expired.valid, false);
  });
});
