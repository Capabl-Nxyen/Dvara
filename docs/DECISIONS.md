# Design Decisions & Trade-Offs (Dvara)

Six concrete engineering decisions behind the lecture-hall booking register, each with its real trade-off and what breaks first at 10× load.

---

## 1. Kernel-Level Overlap Constraint (`EXCLUDE USING gist`) + Sorted Advisory Lock

- **Decision:** Every active allocation (`held`, `confirmed`, `key_out`, `maintenance`) is guarded by PostgreSQL's `EXCLUDE USING gist (resource_id WITH =, period WITH &&)` inside a transaction that first takes `pg_advisory_xact_lock(hashtext(resource_id::text))`.
- **Trade-off:** GiST writes cost more per insert than plain B-tree inserts, and advisory locks serialize bursts targeting the same room. In return, zero overlapping rows can ever commit — even across multiple app instances or raw SQL clients.
- **What breaks first at 10×:** Flash-crowd contention right when a popular room (e.g., Seminar Hall) opens for a festival week will queue requests behind the advisory lock and cause tail-latency spikes. First fix: move high-contention writes to `INSERT ... ON CONFLICT DO NOTHING`, add short per-user rate limits, and stagger slot release windows.

## 2. Row-Locked Quota Guard (`SELECT ... FOR UPDATE` on `users`)

- **Decision:** Check a student's max 2 open (`held`) requests only after locking their `users` row inside the same insert transaction.
- **Trade-off:** Serializes a single student's simultaneous submissions, adding one round-trip (~5–15 ms local, ~200 ms remote). Completely eliminates the TOCTOU race where two parallel clicks on different rooms both see `count = 1` and both commit.
- **What breaks first at 10×:** If a student's row is also locked frequently by profile updates or strike writes, lock waits can pile up. First fix: keep the `users` table narrow and move quota counters into a dedicated `user_booking_counters` row or materialized advisory lock (`hashtext('quota:' || user_id)`).

## 3. Lazy Expiry Instead of Background Cron Jobs

- **Decision:** Both approval expiry (`min(24h, start - 2h)`) and key-pickup no-shows (`start + 20m`) are evaluated lazily via `runLazyExpiryInTx()` at the start of reads/writes using `FOR UPDATE SKIP LOCKED` rather than depending on an external cron worker.
- **Trade-off:** Zero infra complexity and works identically on free serverless tiers that sleep. Downside: an overdue hold remains marked `held` in raw SQL until the next read/write hits the app, and strikes are issued on demand rather than at the exact second the window closes.
- **What breaks first at 10×:** Read-heavy endpoints running `runLazySweep()` inside every `GET /api/rooms` request will add write load to read paths. First fix: move expiry sweeping to a dedicated `pg_cron` job running every 30–60 seconds and keep opportunistic sweeping only on write paths.

## 4. Single Authoritative State Machine Table

- **Decision:** All lifecycle transitions (`held -> confirmed|rejected|expired|cancelled`, `confirmed -> key_out|no_show|cancelled|displaced`, `key_out -> returned`) live in one table (`ALLOWED_TRANSITIONS` in `src/lib/state-machine.ts`) and run through one transactional helper (`executeTransitionInTx`) that writes `audit_logs` on every move.
- **Trade-off:** Slightly stricter than ad-hoc `UPDATE bookings SET status = ...` handlers (e.g., Security Desk cannot jump straight from `held` to `key_out`, and Admin cannot mutate `returned`). Guarantees audit completeness and removes drift between routes.
- **What breaks first at 10×:** As workflow exceptions multiply (e.g., partial extensions, multi-day bookings, proxy pickups), a flat table grows awkward. First fix: split booking lifecycle from per-day key-custody handover records.

## 5. Key-Code Custody with 5-Strike Lockout & Admin Reissue

- **Decision:** Faculty approval generates a random 6-digit numeric code valid from `start - 15m` to `start + 20m`. Security Desk checks it using constant-time comparison (`crypto.timingSafeEqual`); 5 wrong entries lock the code until an Admin reissues a new one.
- **Trade-off:** Prevents casual shoulder-surfing and unapproved pickups without requiring campus RFID hardware or student mobile apps. Downside: if a student forgets their ID card or their phone dies, Security Desk cannot bypass the code — they must route through Admin reissue.
- **What breaks first at 10×:** Manual keypad entry at shift change between lectures creates a physical desk queue if 15 groups arrive at 5:45 pm. First fix: add a printable/QR representation alongside the 6-digit code fallback.

## 6. Supply-Anchored Rollout + Deep-Linked Nudges Instead of Push Notifications

- **Decision:** Keep the cold-start footprint tiny — the register works as soon as one room admin adopts it. Instead of building native push notifications or paid WhatsApp Business API integration, students send one-tap `wa.me` or `mailto:` nudges linking to `/requests?focus=<id>` (requiring faculty login), and approved passes export `.ics` files with a 30-minute reminder.
- **Trade-off:** Zero external vendor cost and works even when faculty don't check the app daily. Downside: reminders are user-initiated rather than automated, and an unlogged WhatsApp DM can still create a social "split-brain" if staff hand out keys without logging them.
- **What breaks first at 10×:** Popular faculty advisors receive too many scattered WhatsApp pings. First fix: add batched daily email digests summarizing all pending requests naming each faculty member.

## 7. Short-Notice Hold Expiry Clamping

- **Decision:** Previously, requests starting within 2 hours were rejected with HTTP `400` because `min(now + 24h, start - 2h)` expired immediately — making the pre-filled "next free hour" chip dead on arrival. Approval expiry now uses `min(start, max(requested + 30 min, min(requested + 24 h, start - 2 h)))`: far-future bookings cap at 24 h, medium-term bookings expire 2 h before start, 1 h-out bookings get a 30 min review window, and 20 min-out bookings expire at start time.
- **Trade-off:** Short-notice clubs can actually request an upcoming empty room without a dead-end error, while still preventing stale holds from blocking past the slot start. Downside: faculty has a narrow 20–30 min window to catch urgent requests via a nudge link.
- **What breaks first at 10×:** Urgent requests close to start time generate bursty faculty nudge messages. First fix: add a dedicated "Urgent (< 2 h)" filter or escalation to the Room Office Admin when faculty cannot respond in time.

## Strike Rules (Every Event That Issues a Strike)

Exactly three events insert a row into `strikes`:
1. **No-show:** Approved booking whose key is not collected within 20 min of start (`runLazyExpiryInTx` → `key.no_show`).
2. **Not cleaned:** Key returned to Security Desk with room condition `not_cleaned` (`returnKey`).
3. **Damaged:** Key returned to Security Desk with room condition `damaged` (`returnKey`).

Normal `fine` returns, cancellations, faculty rejections, approval expiries, maintenance displacements, and wrong-code lockouts do **not** issue strikes. Three uncleared strikes within 30 days pause new requests for **7 days from the 3rd (latest) active strike**. Admin can clear any strike with a mandatory reason (audit-logged).

## 8. Door Sign 30-Minute Auto-Refresh Cap

- **Decision:** The public read-only door sign (`/room/[slug]`) polls every 30 s only while the browser tab is visible (`!document.hidden`), and stops automatically after 30 minutes with a `"Tap to refresh"` button.
- **Trade-off:** Protects free-tier Neon compute hours and prevents idle wallboards from keeping serverless Postgres awake 24/7. Downside: a hallway tablet left unattended longer than 30 min pauses updates until someone taps it.
- **What breaks first at 10×:** Dozens of live corridor tablets polling Postgres every 30 s will create unnecessary DB wakeups and read load. First fix: cache `GET /api/rooms/[slug]/door` at the CDN edge (`s-maxage=15, stale-while-revalidate=30`) or push changes over SSE/WebSocket when bookings mutate.

## 9. Admin Overrides with Dual Sorted Advisory Locks

- **Decision:** Admins can release any `held` or `confirmed` booking (`status -> displaced`, freeing the slot at once) or move it to another room at the same date and time while keeping the 6-digit key code unchanged. Move takes `pg_advisory_xact_lock(hashtext(room_id::text))` on **both** rooms in sorted ID order inside one transaction; the `EXCLUDE USING gist` constraint decides conflicts (`23P01` → HTTP `409` with free rooms), and AV bookings are refused for rooms without a projector. Overrides are forbidden once the key is out (`key_out`).
- **Trade-off:** Taking two locks in sorted order prevents AB-BA deadlocks when two admins swap rooms simultaneously, and refusing `key_out` overrides stops mid-event room confusion. Downside: moving a booking forces an admin to check capacity manually if a club has more students than the destination room holds.
- **What breaks first at 10×:** Bulk exam-week reallocations moving 20 bookings sequentially through single-room locks will cause brief wait queues. First fix: add a batch move endpoint that sorts all involved room IDs once and runs moves in one coordinated plan, plus capacity enforcement on target rooms.

## 10. Transactional Notices Outbox + Optional `after()` Webhook

- **Decision:** Every state change inserts a row into `notices` **inside the same database transaction** as the booking mutation (`request_made` → faculty; `approved`, `rejected`, `expired`, `released`, `moved`, `strike_added` → student; `key_overdue` → holder and next booking holder). Notice text is sanitized so a 6-digit key code can never appear. When `NOTIFY_WEBHOOK_URL` is configured, JSON payloads containing both `text` and `content` (Slack/Discord compatible) are POSTed after the HTTP response via Next.js `after()` with a 3-second timeout. Failed deliveries never fail the booking request and are retried lazily on later requests (max 3 attempts).
- **Trade-off:** Zero lost or phantom notices on rollback, and zero latency added to booking API calls. Downside: without a background queue worker, unsent webhooks only retry when another request arrives, and 3 failed attempts stop automatic retries until inspected.
- **What breaks first at 10×:** High write volume triggers repeated lazy `flushPendingNotices()` scans on `/api/auth/me`, and a slow webhook endpoint ties up serverless `after()` executions for 3 s each. First fix: move webhook flushing to a dedicated queue worker (e.g., Upstash QStash / Vercel Queues) with exponential backoff and a dead-letter view in `/admin`.

## 11. Unreproduced `/api/rooms` Post-Reset Error & Hardening

- **What happened:** During an earlier run of `scripts/test-concurrency.mjs` against Neon `production`, one `GET /api/rooms` call right after `POST /api/admin/reset-demo` returned a payload without `rooms`, and the next run passed. Because the route handler did not log `sqlstate` at the time, the exact error code was lost.
- **Reproduction attempt:** `scripts/test-reset-race.mjs` ran 20 rounds of admin reset + 10 parallel GETs (`rooms`, `bookings`, `notices`, `desk`) and 20 rounds of idle auto-reset (`DEMO_RESET_THROTTLE_MS=0`, `last_active_at` shifted 2 h back) + 10 parallel GETs with a failing `NOTIFY_WEBHOOK_URL` on Neon `rooms`. All 40 rounds (400 parallel GETs, 1 reset/round) returned HTTP `200` — the failure did **not** reproduce.
- **What was hardened:**
  - Unified the advisory lock key (`slotlock:reset-rooms`) across both `ensureDailyDemoReset()` and `resetDemoDataInTx()` so manual and automatic resets share one kernel mutex.
  - Restricted the single transient retry in `src/lib/db.ts` strictly to **pure `SELECT`/`WITH` reads** (`isRetryableReadQuery`) on connection/deadlock errors (`40P01`, `40001`, `57P01`–`57P03`, `08000`–`08006`, `ECONNRESET`, `ETIMEDOUT`, `"Connection terminated"`). Mutating SQL is never auto-retried in `db.ts`.
  - Transaction-level single retries occur **only** on `SQLSTATE 40P01` (deadlock — guaranteed rolled back by PostgreSQL) in `createRoomRequest`, `moveBookingToRoomAsAdmin`, and `resetDemoData`. Repeated `createRoomRequest` calls carrying the same `idempotencyKey` hit the pre-check or `UNIQUE` constraint (`23505`) and return HTTP `200` (`idempotentReplay: true`) instead of creating duplicates or returning `409`.
  - Added structured server-side `console.error` logging with `sqlstate` in `/api/rooms`, `/api/bookings`, and `/api/notices`, plus `"Try again"` error banners on every register screen so future failures are visible immediately instead of failing silently.
