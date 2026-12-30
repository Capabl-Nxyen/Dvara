/**
 * Reset & Idle Auto-Reset Race Suite
 * Reproduces:
 *   A. 20 rounds of admin POST /api/admin/reset-demo followed immediately by
 *      10 parallel GETs (/api/rooms, /api/bookings, /api/notices, /api/bookings?desk=true).
 *   B. 20 rounds of idle auto-reset path: set demo_meta.last_active_at to 2 hours ago in SQL,
 *      then fire the same 10 parallel GETs together (requires server started with
 *      DEMO_RESET_THROTTLE_MS=0 so the in-memory 60 s throttle does not hide the race).
 *
 * Asserts:
 *   - Every single GET returns HTTP 200 with valid JSON array/object data.
 *   - Exactly ONE reset audit entry runs per round.
 *
 * Usage:
 *   BASE_URL=http://localhost:3005 node scripts/test-reset-race.mjs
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
const ROUNDS = Number(process.env.ROUNDS || 20);
if (!DATABASE_URL) throw new Error("DATABASE_URL missing.");

const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  ssl: DATABASE_URL.includes("localhost") || DATABASE_URL.includes("127.0.0.1")
    ? undefined
    : { rejectUnauthorized: false },
});

function futureIstDate(daysAhead) {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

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
    data = { raw: text };
  }
  return {
    status: res.status,
    cookie: res.headers.get("set-cookie")?.split(";")[0] ?? null,
    data,
  };
}

function buildTenGets(adminCookie, studentCookie, dateStr) {
  return [
    ["rooms-1", `/api/rooms?date=${dateStr}`, studentCookie],
    ["rooms-2", `/api/rooms?date=${dateStr}`, adminCookie],
    ["rooms-3", `/api/rooms?date=${dateStr}`, studentCookie],
    ["bookings-1", `/api/bookings?mine=true`, studentCookie],
    ["bookings-2", `/api/bookings?facultyInbox=true`, adminCookie],
    ["bookings-3", `/api/bookings`, adminCookie],
    ["notices-1", `/api/notices`, studentCookie],
    ["notices-2", `/api/notices`, adminCookie],
    ["desk-1", `/api/bookings?desk=true`, adminCookie],
    ["desk-2", `/api/bookings?desk=true`, adminCookie],
  ];
}

function validateResponse(label, res) {
  if (res.status !== 200) {
    return `${label}: HTTP ${res.status} — ${JSON.stringify(res.data)}`;
  }
  if (label.startsWith("rooms-") && (!Array.isArray(res.data?.rooms) || res.data.rooms.length === 0)) {
    return `${label}: missing or empty rooms array`;
  }
  if ((label.startsWith("bookings-") || label.startsWith("desk-")) && !Array.isArray(res.data?.bookings)) {
    return `${label}: missing bookings array`;
  }
  if (label.startsWith("notices-") && !Array.isArray(res.data?.notices)) {
    return `${label}: missing notices array`;
  }
  return null;
}

async function main() {
  const adminLogin = await http("POST", "/api/auth/demo-login", { role: "admin" });
  const studentLogin = await http("POST", "/api/auth/demo-login", { role: "student" });
  assert.equal(adminLogin.status, 200);
  assert.equal(studentLogin.status, 200);
  const adminCookie = adminLogin.cookie;
  const studentCookie = studentLogin.cookie;
  const dateStr = futureIstDate(1);
  const failures = [];

  console.log(`=== Phase A: ${ROUNDS} rounds of admin reset + 10 parallel GETs ===`);
  for (let round = 1; round <= ROUNDS; round++) {
    const resetRes = await http("POST", "/api/admin/reset-demo", undefined, adminCookie);
    if (resetRes.status !== 200) {
      failures.push(`A round ${round} reset: HTTP ${resetRes.status} — ${JSON.stringify(resetRes.data)}`);
      continue;
    }

    const gets = buildTenGets(adminCookie, studentCookie, dateStr);
    const results = await Promise.all(
      gets.map(async ([label, path, cookie]) => {
        const r = await http("GET", path, undefined, cookie);
        return [label, r];
      })
    );
    for (const [label, r] of results) {
      const err = validateResponse(label, r);
      if (err) failures.push(`A round ${round} ${err}`);
    }

    const resetCountRes = await pool.query(
      `SELECT count(*)::int AS c FROM audit_logs WHERE action IN ('demo.reset', 'demo.idle_auto_reset')`
    );
    const count = resetCountRes.rows[0].c;
    if (count !== 1) {
      failures.push(`A round ${round}: expected 1 reset audit row, got ${count}`);
    }
    if (round % 5 === 0 || round === ROUNDS) {
      console.log(`  Phase A progress: ${round}/${ROUNDS} (failures so far: ${failures.length})`);
    }
  }

  console.log(`=== Phase B: ${ROUNDS} rounds of idle auto-reset (last_active_at = -2h) + 10 parallel GETs ===`);
  for (let round = 1; round <= ROUNDS; round++) {
    await pool.query(
      `UPDATE demo_meta SET last_active_at = now() - interval '2 hours' WHERE key = 'last_reset_ist_date'`
    );
    const gets = buildTenGets(adminCookie, studentCookie, dateStr);
    const results = await Promise.all(
      gets.map(async ([label, path, cookie]) => {
        const r = await http("GET", path, undefined, cookie);
        return [label, r];
      })
    );
    for (const [label, r] of results) {
      const err = validateResponse(label, r);
      if (err) failures.push(`B round ${round} ${err}`);
    }

    const resetCountRes = await pool.query(
      `SELECT count(*)::int AS c FROM audit_logs WHERE action IN ('demo.reset', 'demo.idle_auto_reset')`
    );
    const count = resetCountRes.rows[0].c;
    if (count !== 1) {
      failures.push(`B round ${round}: expected 1 reset audit row, got ${count}`);
    }
    if (round % 5 === 0 || round === ROUNDS) {
      console.log(`  Phase B progress: ${round}/${ROUNDS} (failures so far: ${failures.length})`);
    }
  }

  // Leave clean reset at end
  await http("POST", "/api/admin/reset-demo", undefined, adminCookie);

  if (failures.length > 0) {
    console.error(`\nRESET RACE FAILED (${failures.length} failure(s)):`);
    for (const f of failures) console.error("  -", f);
    process.exit(1);
  }
  console.log(`\nALL RESET RACE CHECKS PASSED (${ROUNDS * 2} rounds, ${ROUNDS * 20} parallel GETs, 1 reset/round).`);
}

main()
  .catch((err) => {
    console.error("SCRIPT ERROR:", err);
    process.exit(1);
  })
  .finally(async () => {
    await pool.end();
  });
