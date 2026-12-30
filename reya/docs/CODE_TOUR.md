# Code Tour — The 10 Files That Matter Most

Read these ten files in order to understand every critical invariant, edge case, and screen in **Dvara**.

---

## 1. `src/db/schema.sql` — The Source of Truth
- **What it does:** Defines PostgreSQL tables (`users`, `resources`, `bookings`, `booking_allocations`, `strikes`, `audit_logs`, `notices`, `demo_meta`) and the kernel-level overlap constraint.
- **The one block to understand:** `CONSTRAINT alloc_no_overlap EXCLUDE USING gist (resource_id WITH =, period WITH &&) WHERE (status IN ('held', 'confirmed', 'key_out', 'maintenance'))`. PostgreSQL itself refuses any two overlapping active bookings on the same room.
- **Judge Q1:** *Why put overlap prevention in PostgreSQL instead of checking with `SELECT` in Node?*  
  **Answer:** Under PostgreSQL's default `READ COMMITTED` isolation, two parallel `SELECT`s can both see "free" and both `INSERT`. The GiST exclusion constraint makes overlapping active rows mathematically unwriteable, even across multiple app instances.
- **Judge Q2:** *Why is `period` built with `AT TIME ZONE 'UTC'` and `[)`?*  
  **Answer:** `AT TIME ZONE 'UTC'` keeps the generated column expression immutable (required by Postgres), and the half-open `[)` range lets back-to-back bookings like `6:00–7:00 pm` and `7:00–8:00 pm` coexist cleanly.

---

## 2. `src/lib/state-machine.ts` — One Authoritative Lifecycle Table
- **What it does:** Lists the exact 10 allowed `(from, to, allowedActors)` moves and which statuses block a room slot.
- **The one function to understand:** `canTransition(from, to, actor)` — returns `{ allowed, rule, reason }` and rejects illegal jumps (like `held -> key_out`) or unauthorized roles (like a student approving their own booking).
- **Judge Q1:** *What happens if someone adds a new terminal status like `displaced`?*  
  **Answer:** Both `ALLOWED_TRANSITIONS` (`held|confirmed -> displaced` by `admin`) and the exclusion constraint's `WHERE` whitelist stay aligned, so transitioning to `displaced` frees the slot automatically.
- **Judge Q2:** *Can an admin edit a booking back from `returned` to `key_out`?*  
  **Answer:** No. `returned` has no outgoing rules in `ALLOWED_TRANSITIONS`, preserving an honest audit trail.

---

## 3. `src/lib/db.ts` — Pooled Connections & Transactions
- **What it does:** Creates a singleton `pg.Pool` (`max: 16`, `connectionTimeoutMillis: 30_000`) and exposes `withTransaction(fn)` plus error-code helpers (`isPgExclusionViolation` checking SQLSTATE `23P01`).
- **The one function to understand:** `withTransaction(fn)` — acquires a pooled client, runs `BEGIN`, commits on success, rolls back on any thrown error, and always releases the client in `finally`.
- **Judge Q1:** *Why is `connectionTimeoutMillis` 30 seconds instead of 5 or 8?*  
  **Answer:** Over high-RTT links (India → Ohio Neon), 8 parallel booking requests serialized behind a room advisory lock wait briefly for the pool; 8 s caused spurious HTTP `500` timeouts under burst load, while 30 s lets all 8 finish cleanly (`1×201 + 7×409`).
- **Judge Q2:** *What happens to notices or audit logs if an insert hits `23P01`?*  
  **Answer:** Because they run on the same `client` inside `withTransaction`, the `ROLLBACK` removes them completely — zero phantom notices.

---

## 4. `src/lib/key-custody.ts` — Key Windows & Short-Notice Hold Expiry
- **What it does:** Pure time math for 6-digit key code generation, pickup windows (`[start - 15m, start + 20m]`), overdue detection (`end + 15m`), lockout limit (`5` wrong tries), and hold expiry clamping.
- **The one function to understand:** `getApprovalExpiryIso(startsAtIso)` — computes `min(start, max(now + 30m, min(now + 24h, start - 2h)))`.
- **Judge Q1:** *Why didn't you just use `min(now + 24h, start - 2h)`?*  
  **Answer:** If a student picks the pre-filled "next free hour" chip starting in 1 hour, `start - 2h` is already in the past, making the request dead on arrival. Clamping up to `min(start, now + 30m)` gives faculty a short real review window without extending past slot start.
- **Judge Q2:** *Why use `crypto.randomInt` instead of `Math.random()`?*  
  **Answer:** `crypto.randomInt(0, 1_000_000)` produces unbiased cryptographically random 6-digit codes, paired with `crypto.timingSafeEqual` during desk verification.

---

## 5. `src/lib/guardrails.ts` — Quota & 3-Strike Suspension Math
- **What it does:** Defines `MAX_OPEN_REQUESTS = 2`, `STRIKE_LIMIT = 3`, 30-day rolling window, and 7-day suspension calculated from the **3rd (latest)** active strike.
- **The one function to understand:** `evaluateStrikes(strikes, nowMs)` — filters uncleared strikes within 30 days, sorts newest-first, and suspends for 7 days from `active[0].createdAt`.
- **Judge Q1:** *Earlier, a bug lifted the suspension too early — how was it caught and fixed?*  
  **Answer:** The HTTP walkthrough asserted the exact lift date (`7` days after the 3rd strike) and caught `active[STRIKE_LIMIT - 1]` (oldest) being used instead of `active[0]` (latest).
- **Judge Q2:** *How do you stop a student from submitting 3 requests at the exact same millisecond to bypass the limit of 2?*  
  **Answer:** `createRoomRequest` locks the student's `users` row with `SELECT id FROM users WHERE id = $1 FOR UPDATE` before counting open `held` rows inside the same transaction.

---

## 6. `src/lib/cost.ts` — Pure Cost Estimator
- **What it does:** Calculates the live room charge estimate in IST (`₹217/hr` attender + `₹317/hr` AV after 5 pm on working days; `₹1,736/day` + `₹2,536/day` AV on Sat/Sun).
- **The one function to understand:** `estimateBookingCost(startsAtIso, endsAtIso, avNeeded)` — pure, zero DB calls, runs identically in the browser sheet and server insert transaction.
- **Judge Q1:** *Why compute it on the server too if the UI already shows it?*  
  **Answer:** Never trust client-supplied prices; the server recomputes and stores `cost_estimate_inr` and `cost_breakdown` inside `createRoomRequest`.
- **Judge Q2:** *What happens for a booking crossing 5 pm (e.g., 4 pm–7 pm on a weekday)?*  
  **Answer:** Only the overlapping 2 hours after 5 pm IST are billed (`2 × 217 = ₹434` without AV).

---

## 7. `src/lib/booking-service.ts` — The Transactional Core
- **What it does:** Orchestrates every workflow mutation: `createRoomRequest`, `decideFacultyRequest`, `giveKeyWithCode`, `returnKey`, `releaseBookingAsAdmin`, `moveBookingToRoomAsAdmin`, `createMaintenanceBlock`, `runLazyExpiryInTx`, and `ensureDailyDemoReset`.
- **The one function to understand:** `createRoomRequest(actor, input)` — acquires `SELECT id FROM users WHERE id = $1 FOR UPDATE` (quota lock) and `pg_advisory_xact_lock(hashtext(room_id::text))` (room lock), runs lazy expiry, checks 3-strike suspension and max 2 open requests, inserts `bookings` + `booking_allocations` + `audit_logs` + `notices` in one transaction, and retries once on deadlock `40P01` before returning `409`.
- **Also inside this file (must know for Q&A):**
  - **Booking transaction & locks:** Locks the user row first (`FOR UPDATE`), then takes sorted room advisory locks so concurrent double-clicks serialize cleanly without AB-BA deadlocks.
  - **Quota lock:** Counting open `held` rows happens strictly *after* locking the student's `users` row inside the insert transaction, closing the TOCTOU race (`1×201 + 1×409 QUOTA_EXCEEDED`).
  - **Lazy expiry (`runLazyExpiryInTx`):** Uses `FOR UPDATE OF b SKIP LOCKED` to expire unanswered `held` rows, mark uncollected `confirmed` keys as `no_show` (+1 strike), and insert deduplicated `key_overdue` notices — no external cron required.
  - **Demo reset (`ensureDailyDemoReset` & `resetDemoDataInTx`):** In `DEMO_MODE=true`, resets sample data relative to `now()` on the first request of a new IST day or after 60 idle minutes under `pg_advisory_xact_lock(hashtext('slotlock:daily-reset'))`, throttling `last_active_at` writes to at most once per minute in SQL.
  - **Admin move (`moveBookingToRoomAsAdmin`):** Takes `pg_advisory_xact_lock` on **both** rooms in sorted ID order, checks AV/projector compatibility, updates `booking_allocations.resource_id` (letting `EXCLUDE USING gist` block conflicts with `23P01`), keeps `key_code` unchanged, and writes audit + `moved` notice in one transaction.
  - **Key custody (`giveKeyWithCode` & `returnKey`):** Uses `crypto.timingSafeEqual` on the 6-digit code; commits wrong-attempt counters (`5` tries → locked) by returning a result object inside `withTransaction` and throwing `409` inside `.then(...)` after `COMMIT`.
- **Judge Q1:** *Why sort the two room IDs before locking them in `moveBookingToRoomAsAdmin`?*  
  **Answer:** If Admin 1 moves `LH-2 → LH-3` while Admin 2 moves `LH-3 → LH-2`, unsorted locks deadlock (`40P01`). Sorting guarantees both acquire locks in the exact same order.
- **Judge Q2:** *Why does `ensureDailyDemoReset` take the advisory lock only when a reset is actually due?*  
  **Answer:** Normal requests only check `demo_meta` and update `last_active_at` at most once per minute with a SQL guard, avoiding unnecessary lock contention on every page load.

---

## 8. `src/lib/notice-templates.ts` & `src/lib/notices.ts` — Transactional Outbox & Webhook
- **What it does:** Inserts notices inside the same transaction as the triggering booking change, guarantees no 6-digit key code ever appears in a notice, and optionally delivers JSON (`text` + `content`) to `NOTIFY_WEBHOOK_URL` via Next.js `after()` with a 3-second timeout and 3 lazy retries.
- **The one function to understand:** `flushPendingNotices()` — claims unsent rows with `FOR UPDATE SKIP LOCKED`, increments `attempts`, POSTs outside any open DB transaction, and sets `sent_at` on HTTP `2xx` while swallowing errors so booking APIs never fail.
- **Judge Q1:** *Why use `FOR UPDATE SKIP LOCKED` when claiming unsent notices?*  
  **Answer:** On serverless platforms, two concurrent requests may trigger `after()` at the same time; `SKIP LOCKED` ensures each notice is claimed by at most one worker without blocking.
- **Judge Q2:** *Why redact `\b\d{6}\b` instead of just reminding developers not to pass `keyCode`?*  
  **Answer:** Defense in depth — even if a future template or user-entered reason accidentally includes a 6-digit code, `sanitizeNoticeText` replaces it before persistence and delivery.

---

## 9. `src/app/api/admin/bookings/[id]/move/route.ts` — Thin Validated Route Handler
- **What it does:** Representative thin API route: loads the session user, validates JSON with Zod (`adminMoveBookingSchema`), calls `moveBookingToRoomAsAdmin`, schedules `after(() => flushPendingNotices())`, and maps `SlotLockError` to its HTTP status (`400`/`403`/`409`).
- **The one function to understand:** `POST(req, context)` — zero SQL in the route handler; all authorization (`actor.role !== "admin"` → `403`) and locking stay inside `booking-service.ts`.
- **Judge Q1:** *Why put `after(() => flushPendingNotices())` in the route handler rather than inside `booking-service.ts`?*  
  **Answer:** It keeps `booking-service.ts` independent of Next.js request context so scripts and unit tests can import it cleanly, while production routes still flush webhooks after returning the HTTP response.
- **Judge Q2:** *What stops a student from calling `/api/admin/bookings/:id/move` directly with `curl`?*  
  **Answer:** `moveBookingToRoomAsAdmin` checks `actor.role !== "admin"` first and immediately throws HTTP `403` before touching the booking.

---

## 10. `src/components/DoorSignView.tsx` (and `src/app/room/[slug]/page.tsx`) — Public Door Sign
- **What it does:** Renders a no-login, read-only hallway status display (`Free until ...`, `In use until ...`, `Blocked until ...`) showing only today's next 3 bookings (time and purpose only — zero names, roll numbers, or emails).
- **The one function to understand:** The visibility-aware polling effect — refreshes every `30 s` only while `!document.hidden`, and automatically halts after `30 minutes` with a `"Tap to refresh"` button to protect free-tier database compute.
- **Judge Q1:** *How do you guarantee student privacy on a public URL with no login?*  
  **Answer:** `getDoorSign()` in `booking-service.ts` never selects `user_name`, `roll_no`, or `email` in its SQL query; the API payload literally does not contain personal fields.
- **Judge Q2:** *Why stop polling after 30 minutes instead of polling forever?*  
  **Answer:** An unattended hallway tablet hitting serverless Postgres every 30 seconds 24/7 burns compute hours on Neon's free tier; capping at 30 min with one-tap resume avoids surprise bills.
