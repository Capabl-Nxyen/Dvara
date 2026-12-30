/**
 * Full End-to-End HTTP Workflow Walkthrough (Branch: rooms)
 * Logs in per role via real HTTP, prints EVERY response, and uses SQL ONLY inside
 * this test script to advance time (zero time-travel code exists in the app).
 *
 * Run with one command (requires npm run dev running and DATABASE_URL in env / .env.local):
 *   BASE_URL=http://localhost:3005 node scripts/walk-workflow.mjs
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";

function loadEnvLocal() {
  if (process.env.DATABASE_URL) return;
  const p = resolve(process.cwd(), ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    const k = t.slice(0, i).trim();
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnvLocal();
const BASE_URL = (process.env.BASE_URL || "http://localhost:3005").replace(/\/$/, "");
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL missing. Set it or add .env.local.");
}

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes("localhost") || DATABASE_URL.includes("127.0.0.1")
    ? undefined
    : { rejectUnauthorized: false },
});

async function http(method, path, body, cookie) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return {
    status: res.status,
    cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null,
    data,
  };
}

function show(title, r, pick) {
  console.log(`\n--- ${title} ---`);
  console.log(`HTTP ${r.status}`);
  console.log(typeof pick === "function" ? JSON.stringify(pick(r.data), null, 2) : JSON.stringify(r.data, null, 2));
}

function futureIstDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

async function login(role) {
  const r = await http("POST", "/api/auth/demo-login", { role });
  assert.equal(r.status, 200, `Login failed for ${role}`);
  return { cookie: r.cookie, user: r.data.user };
}

async function main() {
  const student = await login("student");
  const faculty = await login("faculty"); // Dr. Kavita Rao
  const security = await login("security");
  const admin = await login("admin");

  // Clean slate
  const resetStart = await http("POST", "/api/admin/reset-demo", undefined, admin.cookie);
  show("0. Reset demo data (admin)", resetStart);
  assert.equal(resetStart.status, 200);

  const roomsPayload = await http("GET", `/api/rooms?date=${futureIstDate(4)}`);
  const rooms = roomsPayload.data.rooms.map((x) => x.room);
  const lh2 = rooms.find((r) => r.slug === "lh-2");
  const lh3 = rooms.find((r) => r.slug === "lh-3");
  const seminar = rooms.find((r) => r.slug === "seminar-hall");
  const kavita = roomsPayload.data.faculty.find((f) => f.email === "faculty@example.org");
  const rohan = roomsPayload.data.faculty.find((f) => f.email === "faculty2@example.org");

  const d1 = futureIstDate(4);
  const d2 = futureIstDate(5);
  const d3 = futureIstDate(6);

  // 1. Student requests naming OTHER faculty (Dr. Rohan Menon) -> held
  const reqOther = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d1}T18:00:00+05:30`,
      endsAt: `${d1}T19:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: other faculty request",
      facultyId: rohan.id,
      avNeeded: true,
    },
    student.cookie
  );
  show("1a. Student requests naming Dr. Rohan Menon", reqOther, (d) => ({
    id: d.booking?.id,
    status: d.booking?.status,
    facultyName: d.booking?.facultyName,
  }));
  assert.equal(reqOther.status, 201);
  assert.equal(reqOther.data.booking.status, "held");
  const otherReqId = reqOther.data.booking.id;

  // 2a. Dr. Kavita Rao (other faculty) CANNOT see or decide it
  const kavitaInbox = await http("GET", "/api/bookings?facultyInbox=true", undefined, faculty.cookie);
  const leaked = kavitaInbox.data.bookings.some((b) => b.id === otherReqId);
  show("2a. Dr. Kavita Rao inbox omits Rohan's request", kavitaInbox, (d) => ({
    visibleCount: d.bookings.length,
    containsRohanRequest: leaked,
  }));
  assert.equal(leaked, false);

  const kavitaPeek = await http("GET", `/api/bookings/${otherReqId}`, undefined, faculty.cookie);
  show("2b. Dr. Kavita Rao GET other faculty request -> 403", kavitaPeek);
  assert.equal(kavitaPeek.status, 403);

  const kavitaDecideOther = await http(
    "POST",
    `/api/bookings/${otherReqId}/decision`,
    { decision: "approve" },
    faculty.cookie
  );
  show("2c. Dr. Kavita Rao approve other faculty request -> 403", kavitaDecideOther);
  assert.equal(kavitaDecideOther.status, 403);

  // Cancel other request so student has quota room
  await http("POST", `/api/bookings/${otherReqId}/transition`, { targetStatus: "cancelled" }, student.cookie);

  // 1b. Student requests naming Dr. Kavita Rao -> held
  const reqKavita = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh3.id,
      startsAt: `${d1}T18:00:00+05:30`,
      endsAt: `${d1}T19:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: happy path",
      facultyId: kavita.id,
      avNeeded: true,
    },
    student.cookie
  );
  show("1b. Student requests naming Dr. Kavita Rao -> held", reqKavita, (d) => ({
    id: d.booking?.id,
    status: d.booking?.status,
    holdExpiresAt: d.booking?.holdExpiresAt,
  }));
  assert.equal(reqKavita.status, 201);
  const bId = reqKavita.data.booking.id;

  // 3. Student tries to approve or give key -> 403
  const studentApprove = await http(
    "POST",
    `/api/bookings/${bId}/decision`,
    { decision: "approve" },
    student.cookie
  );
  show("3a. Student tries to approve -> 403", studentApprove);
  assert.equal(studentApprove.status, 403);

  const studentGiveKey = await http(
    "POST",
    "/api/desk/give-key",
    { bookingId: bId, code: "123456" },
    student.cookie
  );
  show("3b. Student tries to give key -> 403", studentGiveKey);
  assert.equal(studentGiveKey.status, 403);

  // 2d. Named faculty approves -> confirmed + 6-digit code issued
  const approved = await http(
    "POST",
    `/api/bookings/${bId}/decision`,
    { decision: "approve" },
    faculty.cookie
  );
  show("2d. Named faculty approves -> confirmed + code", approved, (d) => ({
    id: d.booking?.id,
    status: d.booking?.status,
    keyCode: d.booking?.keyCode,
    keyValidFrom: d.booking?.keyValidFrom,
    keyValidUntil: d.booking?.keyValidUntil,
  }));
  assert.equal(approved.status, 200);
  assert.equal(approved.data.booking.status, "confirmed");
  assert.match(approved.data.booking.keyCode, /^\d{6}$/);
  const issuedCode = approved.data.booking.keyCode;

  // 4a. Give key BEFORE window -> refused with clear message
  const tooEarly = await http(
    "POST",
    "/api/desk/give-key",
    { bookingId: bId, code: issuedCode },
    security.cookie
  );
  show("4a. Give key before pickup window -> 409", tooEarly);
  assert.equal(tooEarly.status, 409);
  assert.match(tooEarly.data.error, /too early/i);

  // Move booking time in SQL so pickup window contains now()
  await pool.query(
    `UPDATE bookings SET starts_at = now() - interval '2 minutes', ends_at = now() + interval '58 minutes',
       key_valid_from = now() - interval '17 minutes', key_valid_until = now() + interval '18 minutes'
     WHERE id = $1`,
    [bId]
  );
  await pool.query(
    `UPDATE booking_allocations SET starts_at = now() - interval '2 minutes', ends_at = now() + interval '58 minutes'
     WHERE booking_id = $1`,
    [bId]
  );

  // 4b. Give key INSIDE window -> key_out
  const given = await http(
    "POST",
    "/api/desk/give-key",
    { bookingId: bId, code: issuedCode },
    security.cookie
  );
  show("4b. Give key inside window -> key_out", given, (d) => ({
    id: d.booking?.id,
    status: d.booking?.status,
    keyIssuedAt: d.booking?.keyIssuedAt,
  }));
  assert.equal(given.status, 200);
  assert.equal(given.data.booking.status, "key_out");

  // 5. Take key back, "not_cleaned" + note -> returned + strike
  const returned = await http(
    "POST",
    "/api/desk/return-key",
    { bookingId: bId, condition: "not_cleaned", note: "Chairs left stacked in doorway" },
    security.cookie
  );
  show("5. Take key back (not_cleaned + note) -> returned", returned, (d) => ({
    status: d.booking?.status,
    roomCondition: d.booking?.roomCondition,
    conditionNote: d.booking?.conditionNote,
    strikeIssued: d.strikeIssued,
  }));
  assert.equal(returned.status, 200);
  assert.equal(returned.data.booking.status, "returned");
  assert.equal(returned.data.strikeIssued, true);

  // 6. 5 wrong codes -> locked; admin reissues; new code works
  const lockReq = await http(
    "POST",
    "/api/bookings",
    {
      roomId: seminar.id,
      startsAt: `${d2}T10:00:00+05:30`,
      endsAt: `${d2}T11:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: 5 wrong codes",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  const lockId = lockReq.data.booking.id;
  await http("POST", `/api/bookings/${lockId}/decision`, { decision: "approve" }, faculty.cookie);
  await pool.query(
    `UPDATE bookings SET starts_at = now(), ends_at = now() + interval '60 minutes',
       key_valid_from = now() - interval '15 minutes', key_valid_until = now() + interval '20 minutes'
     WHERE id = $1`,
    [lockId]
  );
  await pool.query(
    `UPDATE booking_allocations SET starts_at = now(), ends_at = now() + interval '60 minutes' WHERE booking_id = $1`,
    [lockId]
  );

  let lastWrong;
  for (let i = 1; i <= 5; i++) {
    lastWrong = await http("POST", "/api/desk/give-key", { bookingId: lockId, code: "000000" }, security.cookie);
  }
  show("6a. 5th wrong code -> KEY_CODE_LOCKED", lastWrong);
  assert.equal(lastWrong.status, 409);
  assert.equal(lastWrong.data.code, "KEY_CODE_LOCKED");

  const reissued = await http("POST", "/api/admin/reissue-key", { bookingId: lockId }, admin.cookie);
  show("6b. Admin reissues key code", reissued, (d) => ({
    keyCode: d.booking?.keyCode,
    keyLocked: d.booking?.keyLocked,
    keyFailedAttempts: d.booking?.keyFailedAttempts,
  }));
  assert.equal(reissued.status, 200);
  assert.equal(reissued.data.booking.keyLocked, false);

  const unlockGive = await http(
    "POST",
    "/api/desk/give-key",
    { bookingId: lockId, code: reissued.data.booking.keyCode },
    security.cookie
  );
  show("6c. Give key with reissued code -> key_out", unlockGive, (d) => ({
    status: d.booking?.status,
  }));
  assert.equal(unlockGive.status, 200);
  assert.equal(unlockGive.data.booking.status, "key_out");

  // 7. Reject with a reason -> slot free
  const rejReq = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d2}T14:00:00+05:30`,
      endsAt: `${d2}T15:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: reject test",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  const rejRes = await http(
    "POST",
    `/api/bookings/${rejReq.data.booking.id}/decision`,
    { decision: "reject", reason: "Academic event clash" },
    faculty.cookie
  );
  show("7a. Reject with reason", rejRes, (d) => ({
    status: d.booking?.status,
    decisionReason: d.booking?.decisionReason,
  }));
  assert.equal(rejRes.data.booking.status, "rejected");

  const rebookAfterReject = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d2}T14:00:00+05:30`,
      endsAt: `${d2}T15:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: slot freed after reject",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  show("7b. Rebook same slot after reject -> 201", rebookAfterReject, (d) => ({
    id: d.booking?.id,
    status: d.booking?.status,
  }));
  assert.equal(rebookAfterReject.status, 201);

  // 8. No answer -> expired -> slot free (shift hold_expires_at via SQL inside test script only)
  const expId = rebookAfterReject.data.booking.id;
  await pool.query(`UPDATE bookings SET hold_expires_at = now() - interval '2 minutes' WHERE id = $1`, [expId]);
  const sweepRes = await http("POST", "/api/admin/sweep", undefined, admin.cookie);
  const expRow = await pool.query(`SELECT status FROM bookings WHERE id = $1`, [expId]);
  show("8a. No answer -> lazy sweep expires hold", sweepRes, () => ({
    bookingStatus: expRow.rows[0]?.status,
  }));
  assert.equal(expRow.rows[0]?.status, "expired");

  const rebookAfterExpire = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d2}T14:00:00+05:30`,
      endsAt: `${d2}T15:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: slot freed after expiry",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  show("8b. Rebook same slot after expiry -> 201", rebookAfterExpire, (d) => ({
    status: d.booking?.status,
  }));
  assert.equal(rebookAfterExpire.status, 201);
  await http("POST", `/api/bookings/${rebookAfterExpire.data.booking.id}/transition`, { targetStatus: "cancelled" }, student.cookie);

  // 9. Key not back 15 min after end -> overdue, next booking warned
  await pool.query(
    `UPDATE bookings SET starts_at = now() - interval '90 minutes', ends_at = now() - interval '30 minutes' WHERE id = $1`,
    [lockId]
  );
  await pool.query(
    `UPDATE booking_allocations SET starts_at = now() - interval '90 minutes', ends_at = now() - interval '30 minutes' WHERE booking_id = $1`,
    [lockId]
  );
  const nextReq = await http(
    "POST",
    "/api/bookings",
    {
      roomId: seminar.id,
      startsAt: `${d3}T16:00:00+05:30`,
      endsAt: `${d3}T17:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: warned next booking",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  const nextGet = await http("GET", `/api/bookings/${nextReq.data.booking.id}`, undefined, student.cookie);
  const overdueGet = await http("GET", `/api/bookings/${lockId}`, undefined, security.cookie);
  show("9. Overdue key + next booking warned", { status: 200, data: {
    overdueKeyStatus: overdueGet.data.booking?.status,
    isOverdue: overdueGet.data.booking?.isOverdue,
    nextBookingWarning: nextGet.data.booking?.overdueWarning,
  }});
  assert.equal(overdueGet.data.booking.isOverdue, true);
  assert.ok(nextGet.data.booking.overdueWarning, "Expected overdueWarning on next booking");

  // 10. 3 strikes -> request refused with lift date; admin clears one -> allowed again
  await pool.query(
    `INSERT INTO strikes (user_id, reason, created_at) VALUES
       ($1, 'Walkthrough strike 2', now() - interval '2 days'),
       ($1, 'Walkthrough strike 3', now() - interval '1 day')`,
    [student.user.id]
  );
  const threeStrikes = await pool.query(
    `SELECT reason, created_at FROM strikes WHERE user_id = $1 AND cleared_at IS NULL ORDER BY created_at ASC`,
    [student.user.id]
  );
  console.log("\n--- 10 (setup). 3 active strike timestamps ---");
  console.log(JSON.stringify(threeStrikes.rows, null, 2));

  const blockedByStrikes = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d3}T10:00:00+05:30`,
      endsAt: `${d3}T11:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: should be blocked",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  show("10a. 3 strikes -> request refused with lift date", blockedByStrikes);
  assert.equal(blockedByStrikes.status, 403);
  assert.equal(blockedByStrikes.data.code, "STRIKE_SUSPENDED");
  const expectedLift = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
  }).format(new Date(new Date(threeStrikes.rows[threeStrikes.rows.length - 1].created_at).getTime() + 7 * 86_400_000));
  assert.ok(blockedByStrikes.data.error.includes(`until ${expectedLift}`), `Expected lift date ${expectedLift} in: ${blockedByStrikes.data.error}`);

  const strikeRow = await pool.query(
    `SELECT id FROM strikes WHERE user_id = $1 AND cleared_at IS NULL ORDER BY created_at DESC LIMIT 1`,
    [student.user.id]
  );
  const cleared = await http(
    "POST",
    "/api/admin/strikes/clear",
    { strikeId: strikeRow.rows[0].id, reason: "Appeal approved by Room Office" },
    admin.cookie
  );
  show("10b. Admin clears one strike", cleared, (d) => ({
    clearedAt: d.strike?.clearedAt,
    clearReason: d.strike?.clearReason,
  }));
  assert.equal(cleared.status, 200);

  const allowedAgain = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d3}T10:00:00+05:30`,
      endsAt: `${d3}T11:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Walkthrough: allowed after strike clear",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  show("10c. Request allowed again after clearing 1 strike -> 201", allowedAgain, (d) => ({
    status: d.booking?.status,
  }));
  assert.equal(allowedAgain.status, 201);

  // 11. .ics has DTSTART in UTC (ending in Z) and 30-min alarm
  const ics = await http("GET", `/api/bookings/${allowedAgain.data.booking.id}/ics`);
  show("11. .ics export check", ics, (body) => ({
    hasUtcDtStart: /DTSTART:\d{8}T\d{6}Z/.test(body),
    has30MinAlarm: body.includes("TRIGGER:-PT30M"),
    dtStartLine: body.split(/\r?\n/).find((l) => l.startsWith("DTSTART:")),
    triggerLine: body.split(/\r?\n/).find((l) => l.startsWith("TRIGGER:")),
  }));
  assert.equal(ics.status, 200);
  assert.match(ics.data, /DTSTART:\d{8}T\d{6}Z/);
  assert.match(ics.data, /TRIGGER:-PT30M/);

  // 12. Admin override: Move booking to another room (key code unchanged) + Release booking
  const ovId = allowedAgain.data.booking.id;
  const ovApprove = await http("POST", `/api/bookings/${ovId}/decision`, { decision: "approve" }, faculty.cookie);
  const ovCode = ovApprove.data.booking.keyCode;
  const moved = await http(
    "POST",
    `/api/admin/bookings/${ovId}/move`,
    { targetRoomId: lh3.id, reason: "Exam seating setup in LH-2" },
    admin.cookie
  );
  show("12a. Admin moves booking to LH-3 (key code unchanged)", moved, (d) => ({
    roomName: d.booking?.roomName,
    status: d.booking?.status,
    keyCodeUnchanged: d.booking?.keyCode === ovCode,
    decisionReason: d.booking?.decisionReason,
  }));
  assert.equal(moved.status, 200);
  assert.equal(moved.data.booking.roomName, "LH-3");
  assert.equal(moved.data.booking.keyCode, ovCode);

  const released = await http(
    "POST",
    `/api/admin/bookings/${ovId}/release`,
    { reason: "Urgent faculty senate meet" },
    admin.cookie
  );
  show("12b. Admin releases booking -> displaced", released, (d) => ({
    status: d.booking?.status,
    decisionReason: d.booking?.decisionReason,
  }));
  assert.equal(released.status, 200);
  assert.equal(released.data.booking.status, "displaced");

  // Clean reset at end
  await http("POST", "/api/admin/reset-demo", undefined, admin.cookie);
  console.log("\nALL 12 WORKFLOW CHECKS PASSED.");
}

main()
  .catch((err) => {
    console.error("WALKTHROUGH FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
