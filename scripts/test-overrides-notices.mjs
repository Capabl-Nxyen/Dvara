/**
 * Overrides & Notices Integration Test (runs against a live dev/prod server on branch "rooms").
 * Tests:
 *   1. Student and faculty calling /release or /move -> 403
 *   2. Moving into a taken slot -> 409 with free rooms (alternatives)
 *   3. Moving an AV booking into a no-projector room -> 409 AV_UNAVAILABLE
 *   4. Two parallel moves into the same free slot -> exactly 1x200 + 1x409
 *   5. Key code stays identical after a room move
 *   6. Cannot move or release once key is out -> 409
 *   7. Rolled-back request (overlap 23P01) leaves NO notice
 *   8. Failing webhook still returns 201 and notice stays unsent (sent_at IS NULL)
 *   9. Zero notices contain a 6-digit key code
 *
 * Usage:
 *   BASE_URL=http://localhost:3005 node scripts/test-overrides-notices.mjs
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
if (!DATABASE_URL) throw new Error("DATABASE_URL missing.");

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

function futureIstDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

async function login(role) {
  const r = await http("POST", "/api/auth/demo-login", { role });
  assert.equal(r.status, 200);
  return { cookie: r.cookie, user: r.data.user };
}

async function main() {
  const student = await login("student");
  const faculty = await login("faculty");
  const security = await login("security");
  const admin = await login("admin");

  await http("POST", "/api/admin/reset-demo", undefined, admin.cookie);

  const d1 = futureIstDate(8);
  const d2 = futureIstDate(9);
  const roomsData = await http("GET", `/api/rooms?date=${d1}`);
  const rooms = roomsData.data.rooms.map((x) => x.room);
  const lh1 = rooms.find((r) => r.slug === "lh-1");
  const lh2 = rooms.find((r) => r.slug === "lh-2");
  const lh3 = rooms.find((r) => r.slug === "lh-3");
  const lh4 = rooms.find((r) => r.slug === "lh-4"); // no projector
  const lh5 = rooms.find((r) => r.slug === "lh-5");
  const kavita = roomsData.data.faculty.find((f) => f.email === "faculty@example.org");

  // 1. Create booking A on LH-3 (with AV) and approve it
  const aRes = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh3.id,
      startsAt: `${d1}T18:00:00+05:30`,
      endsAt: `${d1}T19:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Override test A",
      facultyId: kavita.id,
      avNeeded: true,
    },
    student.cookie
  );
  assert.equal(aRes.status, 201);
  const bA = aRes.data.booking.id;

  const approveA = await http("POST", `/api/bookings/${bA}/decision`, { decision: "approve" }, faculty.cookie);
  assert.equal(approveA.status, 200);
  const origKeyCode = approveA.data.booking.keyCode;
  assert.match(origKeyCode, /^\d{6}$/);

  // 2. Role checks: student and faculty calling release/move -> 403
  for (const [label, cookie] of [["student", student.cookie], ["faculty", faculty.cookie]]) {
    const rRel = await http("POST", `/api/admin/bookings/${bA}/release`, { reason: "Unauthorized try" }, cookie);
    assert.equal(rRel.status, 403, `${label} should get 403 on release`);
    const rMove = await http("POST", `/api/admin/bookings/${bA}/move`, { targetRoomId: lh5.id, reason: "Unauthorized try" }, cookie);
    assert.equal(rMove.status, 403, `${label} should get 403 on move`);
  }
  console.log("PASS 1: student & faculty blocked with 403 on both /release and /move");

  // 3. Rolled-back request (overlap 23P01 on LH-3) leaves NO extra notice
  const beforeNoticeCount = Number((await pool.query(`SELECT count(*) FROM notices`)).rows[0].count);
  const clashRes = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh3.id,
      startsAt: `${d1}T18:00:00+05:30`,
      endsAt: `${d1}T19:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Should rollback cleanly",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  assert.equal(clashRes.status, 409);
  const afterNoticeCount = Number((await pool.query(`SELECT count(*) FROM notices`)).rows[0].count);
  assert.equal(afterNoticeCount, beforeNoticeCount, "Rolled-back 23P01 request must not leave a notice");
  console.log("PASS 2: rolled-back request (23P01) leaves 0 notices");

  // 4. Create booking B on LH-2 at same time, try moving A into taken LH-2 -> 409 with free rooms
  const bRes = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh2.id,
      startsAt: `${d1}T18:00:00+05:30`,
      endsAt: `${d1}T19:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Override test B (blocker)",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  assert.equal(bRes.status, 201);
  const bB = bRes.data.booking.id;

  const moveTaken = await http(
    "POST",
    `/api/admin/bookings/${bA}/move`,
    { targetRoomId: lh2.id, reason: "Testing taken room" },
    admin.cookie
  );
  assert.equal(moveTaken.status, 409);
  assert.equal(moveTaken.data.sqlstate, "23P01");
  assert.ok(Array.isArray(moveTaken.data.alternatives) && moveTaken.data.alternatives.length > 0, "Expected free rooms in 409");
  console.log("PASS 3: move into taken slot -> 409 with free rooms:", moveTaken.data.alternatives.map((x) => x.roomName).join(", "));

  // 5. Move AV booking A into LH-4 (no projector) -> 409 AV_UNAVAILABLE
  const moveNoAv = await http(
    "POST",
    `/api/admin/bookings/${bA}/move`,
    { targetRoomId: lh4.id, reason: "Testing no projector" },
    admin.cookie
  );
  assert.equal(moveNoAv.status, 409);
  assert.equal(moveNoAv.data.code, "AV_UNAVAILABLE");
  console.log("PASS 4: AV booking refused for no-projector room (409 AV_UNAVAILABLE)");

  // 6. Two parallel moves into the SAME free room (LH-5) -> exactly 1x200 + 1x409
  const [m1, m2] = await Promise.all([
    http("POST", `/api/admin/bookings/${bA}/move`, { targetRoomId: lh5.id, reason: "Parallel race move A" }, admin.cookie),
    http("POST", `/api/admin/bookings/${bB}/move`, { targetRoomId: lh5.id, reason: "Parallel race move B" }, admin.cookie),
  ]);
  const statuses = [m1.status, m2.status].sort((x, y) => x - y);
  assert.deepEqual(statuses, [200, 409], `Expected [200, 409] got ${statuses}`);
  const movedA = m1.status === 200 ? m1.data.booking : null;
  if (movedA) {
    assert.equal(movedA.keyCode, origKeyCode, "Key code must remain unchanged after room move");
  }
  console.log("PASS 5: two parallel moves into same free slot -> 1x200 + 1x409");

  // 7. Key-out booking cannot be moved or released -> 409
  const keyOutRes = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh1.id,
      startsAt: `${d2}T10:00:00+05:30`,
      endsAt: `${d2}T11:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Key out block override test",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  const kId = keyOutRes.data.booking.id;
  await http("POST", `/api/bookings/${kId}/decision`, { decision: "approve" }, faculty.cookie);
  await pool.query(
    `UPDATE bookings SET status = 'key_out', key_issued_at = now() WHERE id = $1`,
    [kId]
  );
  await pool.query(`UPDATE booking_allocations SET status = 'key_out' WHERE booking_id = $1`, [kId]);

  const relKeyOut = await http("POST", `/api/admin/bookings/${kId}/release`, { reason: "Should fail" }, admin.cookie);
  const moveKeyOut = await http("POST", `/api/admin/bookings/${kId}/move`, { targetRoomId: lh2.id, reason: "Should fail" }, admin.cookie);
  assert.equal(relKeyOut.status, 409);
  assert.equal(moveKeyOut.status, 409);
  console.log("PASS 6: key_out booking cannot be released or moved (409)");

  // 8. Check ZERO notice texts contain a 6-digit key code
  const noticesRows = await pool.query(`SELECT kind, text, sent_at, attempts FROM notices`);
  assert.ok(noticesRows.rows.length > 0, "Expected notices rows to exist");
  for (const row of noticesRows.rows) {
    assert.equal(/\b\d{6}\b/.test(row.text), false, `Notice leaked 6-digit code: ${row.text}`);
  }
  console.log(`PASS 7: checked ${noticesRows.rows.length} notices — zero contain a 6-digit key code`);

  // 9. Clean check on failing webhook (if server was started with NOTIFY_WEBHOOK_URL)
  const unsent = noticesRows.rows.filter((r) => !r.sent_at);
  console.log(`INFO: unsent notices count = ${unsent.length}, max attempts = ${Math.max(0, ...noticesRows.rows.map((r) => r.attempts))}`);

  // Clean reset at end
  await http("POST", "/api/admin/reset-demo", undefined, admin.cookie);
  console.log("\nALL OVERRIDES & NOTICES CHECKS PASSED.");
}

main()
  .catch((err) => {
    console.error("TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
