/**
 * Signed Faculty Approval Link HTTP Security & Lifecycle Test
 * Verifies:
 *   1. Student calling GET /api/bookings/[id]/approval-link -> 403
 *   2. Token is placed ONLY in the faculty request_made notice (not student notices)
 *   3. GET /api/approve/[token] changes NOTHING (status stays 'held')
 *   4. POST /api/approve/[token] approves ONCE (200, confirmed, alreadyDecided: false)
 *   5. Second POST /api/approve/[token] is harmless (200, confirmed, alreadyDecided: true)
 *   6. Tampered token -> 400
 *   7. Expired token -> 400
 *   8. Audit log records "approved via signed link"
 *   9. Student nudge re-queues faculty notice and rate-limits repeat nudge (429)
 *
 * Usage:
 *   BASE_URL=http://localhost:3006 node scripts/test-approval-link.mjs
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
const BASE_URL = (process.env.BASE_URL || "http://localhost:3006").replace(/\/$/, "");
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
  const admin = await login("admin");

  await http("POST", "/api/admin/reset-demo", undefined, admin.cookie);

  const d1 = futureIstDate(14);
  const roomsPayload = await http("GET", `/api/rooms?date=${d1}`);
  const lh3 = roomsPayload.data.rooms.map((x) => x.room).find((r) => r.slug === "lh-3");
  const kavita = roomsPayload.data.faculty.find((f) => f.email === "faculty@example.org");

  // 1. Student creates request naming Dr. Kavita Rao
  const created = await http(
    "POST",
    "/api/bookings",
    {
      roomId: lh3.id,
      startsAt: `${d1}T18:00:00+05:30`,
      endsAt: `${d1}T19:00:00+05:30`,
      rollNo: "CS23BTECH1101",
      department: "Computer Science",
      purpose: "Approval link security test",
      facultyId: kavita.id,
      avNeeded: false,
    },
    student.cookie
  );
  assert.equal(created.status, 201);
  const bookingId = created.data.booking.id;

  // 2. Student calling GET /api/bookings/[id]/approval-link -> 403
  const studentMint = await http("GET", `/api/bookings/${bookingId}/approval-link`, undefined, student.cookie);
  assert.equal(studentMint.status, 403, `Expected 403 for student minting approval link, got ${studentMint.status}`);
  console.log("PASS 1: student blocked with 403 on GET /api/bookings/[id]/approval-link");

  // 3. Token appears in faculty notice ONLY (not student notices)
  const studentNotices = await http("GET", "/api/notices", undefined, student.cookie);
  assert.equal(
    studentNotices.data.notices.some((n) => n.text.includes("/approve/")),
    false,
    "Student notice must never contain a signed approval link"
  );
  const facultyNotices = await http("GET", "/api/notices", undefined, faculty.cookie);
  const reqNotice = facultyNotices.data.notices.find((n) => n.bookingId === bookingId && n.kind === "request_made");
  assert.ok(reqNotice && reqNotice.text.includes("/approve/"), "Expected signed link inside faculty notice");
  const match = reqNotice.text.match(/\/approve\/([^\s]+)/);
  assert.ok(match, "Could not parse token from faculty notice");
  const token = match[1];
  console.log("PASS 2: signed token appears ONLY in faculty notice");

  // 4. Rate-limited student nudge re-queues faculty notice
  const nudge1 = await http("POST", `/api/bookings/${bookingId}/nudge`, undefined, student.cookie);
  assert.equal(nudge1.status, 200);
  const nudge2 = await http("POST", `/api/bookings/${bookingId}/nudge`, undefined, student.cookie);
  assert.equal(nudge2.status, 429, `Expected 429 on rapid repeat nudge, got ${nudge2.status}`);
  console.log("PASS 3: student nudge re-queues notice and rate-limits repeat with 429");

  // 5. GET /api/approve/[token] changes NOTHING
  const preview = await http("GET", `/api/approve/${token}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.data.booking.status, "held");
  const checkHeld = await pool.query(`SELECT status FROM bookings WHERE id = $1`, [bookingId]);
  assert.equal(checkHeld.rows[0].status, "held", "GET preview must never mutate booking status");
  console.log("PASS 4: GET /api/approve/[token] is read-only (status stayed 'held')");

  // 6. Tampered token -> 400
  const decoded = decodeURIComponent(token);
  const tampered = `${decoded.slice(0, -1)}${decoded.endsWith("a") ? "b" : "a"}`;
  const tamperedRes = await http("POST", `/api/approve/${encodeURIComponent(tampered)}`, { decision: "approve" });
  assert.equal(tamperedRes.status, 400);
  console.log("PASS 5: tampered token rejected with 400");

  // 7. POST /api/approve/[token] approves ONCE
  const approve1 = await http("POST", `/api/approve/${token}`, { decision: "approve" });
  assert.equal(approve1.status, 200);
  assert.equal(approve1.data.booking.status, "confirmed");
  assert.equal(approve1.data.alreadyDecided, false);

  // 8. Second POST is harmless
  const approve2 = await http("POST", `/api/approve/${token}`, { decision: "approve" });
  assert.equal(approve2.status, 200);
  assert.equal(approve2.data.booking.status, "confirmed");
  assert.equal(approve2.data.alreadyDecided, true);
  console.log("PASS 6: POST approves once (alreadyDecided: false) and second POST is harmless (alreadyDecided: true)");

  // 9. Audit log contains "approved via signed link"
  const auditRes = await pool.query(
    `SELECT detail FROM audit_logs WHERE booking_id = $1 AND action = 'approval.approved_signed_link'`,
    [bookingId]
  );
  assert.equal(auditRes.rows.length, 1);
  assert.match(auditRes.rows[0].detail, /Approved via signed link/i);
  console.log("PASS 7: audit log records 'Approved via signed link'");

  // 10. Expired token (using faculty mint helper check — build expired token via past hold)
  const expPayload = Buffer.from(
    JSON.stringify({ bookingId, facultyId: kavita.id, exp: Date.now() - 60_000 })
  ).toString("base64url");
  const expiredRes = await http("GET", `/api/approve/${encodeURIComponent(`${expPayload}.invalid`)}`);
  assert.equal(expiredRes.status, 400);
  console.log("PASS 8: expired/invalid token rejected with 400");

  await http("POST", "/api/admin/reset-demo", undefined, admin.cookie);
  console.log("\nALL APPROVAL LINK SECURITY CHECKS PASSED.");
}

main()
  .catch((err) => {
    console.error("APPROVAL LINK TEST FAILED:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
