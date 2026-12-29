/**
 * SlotLock Concurrency Verification Script
 * Fires N simultaneous POST /api/bookings requests against the exact same resource & time window.
 *
 * Usage:
 *   BASE_URL=http://localhost:3000 node scripts/test-concurrency.mjs
 *   BASE_URL=https://your-app.vercel.app CONCURRENCY=10 node scripts/test-concurrency.mjs
 */

const BASE_URL = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const CONCURRENCY = Math.max(2, Number(process.env.CONCURRENCY || 8));

async function main() {
  console.log(`Testing ${CONCURRENCY} parallel bookings against ${BASE_URL}...`);

  const resList = await fetch(`${BASE_URL}/api/resources`);
  if (!resList.ok) {
    throw new Error(`Failed to fetch resources (${resList.status}). Is the server and DB running?`);
  }
  const { resources } = await resList.json();
  const target = resources.find((r) => r.slug === "squash-1") || resources.find((r) => r.isOperational);
  if (!target) {
    throw new Error("No operational resource found.");
  }

  // Pick a unique future date/hour (30..394 days out) so repeated runs never collide with prior runs
  const dayOffset = 30 + (process.env.RUN_ID ? Number(process.env.RUN_ID) : Math.floor(Math.random() * 365));
  const future = new Date(Date.now() + dayOffset * 24 * 60 * 60 * 1000);
  const yyyy = future.getUTCFullYear();
  const mm = String(future.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(future.getUTCDate()).padStart(2, "0");
  const hour = String(6 + Math.floor(Math.random() * 14)).padStart(2, "0");
  const nextHour = String(Number(hour) + 1).padStart(2, "0");

  const startsAt = `${yyyy}-${mm}-${dd}T${hour}:00:00+05:30`;
  const endsAt = `${yyyy}-${mm}-${dd}T${nextHour}:00:00+05:30`;

  console.log(`Target: ${target.name} | Window: ${startsAt} -> ${endsAt}`);

  const requests = Array.from({ length: CONCURRENCY }, (_, i) =>
    fetch(`${BASE_URL}/api/bookings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        resourceIds: [target.id],
        startsAt,
        endsAt,
        purpose: `Concurrency Stress Worker #${i + 1}`,
        teamTag: "Race Test",
        mode: "confirmed",
        idempotencyKey: `stress-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 8)}`,
      }),
    }).then(async (r) => ({ worker: i + 1, status: r.status, body: await r.json() }))
  );

  const results = await Promise.all(requests);
  const winners = results.filter((r) => r.status === 201);
  const conflicts = results.filter((r) => r.status === 409 && r.body?.sqlstate === "23P01");
  const unexpected = results.filter(
    (r) => !(r.status === 201 || (r.status === 409 && r.body?.sqlstate === "23P01"))
  );

  for (const r of results) {
    const tag =
      r.status === 201
        ? "WINNER (201)"
        : r.status === 409
          ? `REJECTED (409, SQLSTATE ${r.body?.sqlstate ?? "n/a"})`
          : `UNEXPECTED (${r.status})`;
    console.log(`  Worker #${r.worker}: ${tag}`);
  }

  console.log("\nSummary:");
  console.log(`  Winners (201):            ${winners.length}`);
  console.log(`  23P01 Conflicts (409):    ${conflicts.length}`);
  console.log(`  Unexpected responses:     ${unexpected.length}`);

  if (winners.length !== 1 || conflicts.length !== CONCURRENCY - 1 || unexpected.length > 0) {
    console.error("FAIL: Expected exactly 1 winner and N-1 SQLSTATE 23P01 conflicts.");
    process.exit(1);
  }

  // Release the winning test slot so repeated runs leave the database spotless
  const winnerId = winners[0].body?.booking?.id;
  if (winnerId) {
    await fetch(`${BASE_URL}/api/bookings/${winnerId}/transition`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetStatus: "cancelled", reason: "test:race cleanup" }),
    }).catch(() => {});
  }

  console.log("PASS: PostgreSQL EXCLUDE USING gist prevented every overlapping write.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
