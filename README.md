# SlotLock — Concurrency-Safe Campus Shared Resource Booking

> Built for **Lambda Hackathon (Elan & nVision, IIT Hyderabad)** — *Theme: "Beyond the Group Chat: replacing the campus workflows that run on WhatsApp groups and Google Forms."*

SlotLock replaces ad-hoc email threads, WhatsApp group claims, and manual spreadsheets for booking **sports courts, seminar/club rooms, and shared lab equipment** with a **PostgreSQL kernel-verified scheduling ledger**.

---

## 1. The Problem & Who Uses It

**Focus Area 5: Booking Shared Resources**

- **Students** competing for peak-hour evening slots at the SNCC Sports Complex (squash courts, tennis courts, badminton courts) and Tinkerers' Lab equipment.
- **Club Coordinators / Student Reps** booking seminar rooms and bundling portable equipment (e.g., *Seminar Room A-204 + 4K Projector* or *Squash Court 1 + Digital Scoreboard*).
- **Facility Admins / Estate Staff** approving holds, enforcing turnover buffers, and blocking venues for maintenance/renovation.

### Why Today's Workflow Fails
1. **Zero shared state:** Two groups email or DM for the same court concurrently; both assume they have it until they arrive physically.
2. **Unstructured durations & hidden buffers:** Emails say *"around 6 PM for an hour or two"* with zero enforcement of reset/cooldown gaps.
3. **Ghost holds & silent cancellations:** Cancelling inside a WhatsApp thread leaves the spreadsheet/email still marking the slot occupied.
4. **Opaque admin overrides:** Maintenance closures or tournament blocks displace students without an auditable trail.

### Why Students Switch (and the 20% Cold-Start Fix)
Resource booking is **supply-anchored**, not a two-sided marketplace. As soon as **one** Sports Council secretary or room admin declares SlotLock the canonical ledger for a single facility, it works at 20% campus adoption:
- Instant confirmation replaces waiting on email replies.
- One-tap **zero-API `wa.me` share links** post every booking confirmation and daily facility ledger directly into existing WhatsApp groups to bridge the remaining 80% of campus.

---

## 2. How SlotLock Handles the "Messy Parts"

Rather than fragile application-level `SELECT`-then-`INSERT` checks (which fail under PostgreSQL's default `READ COMMITTED` isolation), SlotLock enforces invariants inside the **PostgreSQL kernel** via `btree_gist`:

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE booking_allocations
  ADD CONSTRAINT alloc_no_overlap
  EXCLUDE USING gist (
    resource_id WITH =,
    period WITH &&
  ) WHERE (status IN ('held', 'confirmed', 'checked_in', 'maintenance'));
```

All 6 edge cases can be triggered live from the built-in **Edge-Case Lab** tab:

1. **Parallel Double-Click Race (`Promise.all` → `23P01 → 409`):** Two concurrent `POST /api/bookings` calls race for the same court and window. Exactly one commits (`201 Created`); the loser hits PostgreSQL `SQLSTATE 23P01 (exclusion_violation)` and receives `HTTP 409 Conflict` with the **nearest free alternative slots**.
2. **Half-Open `[start, end)` Boundary Packing:** `tstzrange(starts_at, effective_until, '[)')` makes the upper bound exclusive, so `18:00–19:00` and `19:00–20:00` pack back-to-back cleanly while `18:30–19:30` is rejected.
3. **Invisible Turnover / Setup Buffer:** `buffer_minutes` is snapshotted at insert time, and a UTC-anchored stored generated column `effective_until = ends_at + buffer_minutes` blocks cleanup/cooldown time inside PostgreSQL while the UI cleanly shows the user's booked slot plus a hatched buffer tail.
4. **Expiring Tentative Holds (`now()` Immutability Trap):** PostgreSQL forbids non-immutable functions like `now()` inside an exclusion constraint's `WHERE` predicate. SlotLock combines a partial index (`idx_bookings_held_expiry`), opportunistic sweeping inside `POST /api/bookings`, and a manual `POST /api/admin/sweep-holds` endpoint.
5. **No-Show & Cancel Auto-Release:** Explicit partial `WHERE (status IN ('held', 'confirmed', 'checked_in', 'maintenance'))` guarantees transitioning to `cancelled`, `expired`, or `no_show` immediately releases inventory (conditional `UPDATE ... WHERE status = ANY(...)` prevents double-transitions).
6. **Atomic Multi-Resource Rollback & Maintenance Override:** Bundling *Court + Scoreboard* inserts multiple rows into `booking_allocations` inside a single SQL transaction — if either raises `23P01`, both roll back. Admin maintenance blocks detect overlaps and optionally displace conflicting bookings atomically with a full `audit_logs` record. (Idempotent retries via `idempotency_key` return `200 OK` with `idempotentReplay: true` instead of a duplicate or false `409`.)

---

## 3. Architecture & Tech Stack

- **Framework:** Next.js 15 (App Router, TypeScript)
- **Styling:** Tailwind CSS v4 (mobile-first IST day-grid calendar)
- **Database:** PostgreSQL 15+ (`pg` driver, `btree_gist`, `EXCLUDE USING gist`, `tstzrange`) — Neon / Supabase / Docker Compose ready
- **Validation:** Zod
- **Icons:** Lucide React
- **Time Handling:** Stored strictly as UTC `TIMESTAMPTZ`, rendered in `Asia/Kolkata` (+05:30) at the UI boundary.

```
slotlock/
├── docker-compose.yml              # Local PostgreSQL 16 + auto-applied schema & seed
├── scripts/test-concurrency.mjs    # Standalone N-worker parallel race-condition test
├── docs/PROJECT_REPORT.md          # Round 1 submission report (exportable to PDF)
└── src/
    ├── db/
    │   ├── schema.sql              # btree_gist + EXCLUDE USING gist + audit_logs
    │   ├── seed.sql                # Synthetic IITH demo users, resources & IST bookings
    │   └── migrate.ts              # Idempotent setup CLI (npm run db:setup)
    ├── lib/
    │   ├── db.ts                   # pg Pool, transactions, SQLSTATE 23P01/23505 helpers
    │   ├── booking-service.ts      # Concurrency-safe booking, sweep, maintenance & audit logic
    │   ├── auth.ts                 # HMAC-signed HttpOnly demo role session cookie
    │   ├── time.ts                 # UTC <-> IST (+05:30) conversion & grid math
    │   ├── whatsapp.ts             # Zero-API wa.me link builders
    │   ├── validation.ts           # Zod request schemas
    │   └── types.ts                # Shared TS interfaces & synthetic demo personas
    ├── app/api/                    # REST API routes (health, auth, resources, bookings, admin)
    └── components/                 # DayGrid, ResourceSidebar, BookingModal, EdgeCaseLab, AdminPanel
```

### API Endpoints

| Method & Path | Purpose | Concurrency / Error Behavior |
|---|---|---|
| `GET /api/health` | DB connectivity + `btree_gist` check | `503` if DB unreachable |
| `GET /api/auth/me` | Current demo persona session | Signed HttpOnly cookie |
| `POST /api/auth/demo-login` | Switch role (`student`/`club_rep`/`admin`) | Disabled when `DEMO_MODE=false` |
| `GET /api/resources?category=` | List facilities, buffers, offline flags | Read-only |
| `GET /api/resources/:id/availability?date=` | Active ranges + free slots (IST) | Uses GiST index `idx_alloc_resource_period` |
| `GET /api/bookings` | List active or all bookings | Filter by `mine`, `resourceId`, `date` |
| `POST /api/bookings` | Create single or multi-resource booking | Catches `23P01` → `409 Conflict` + alternatives; idempotent retries → `200` |
| `POST /api/bookings/:id/transition` | `checked_in`, `cancelled`, `no_show`, `confirmed` | Role-checked + conditional `UPDATE` |
| `POST /api/admin/sweep-holds` | Expire stale `held` bookings | Transactional update + audit entry |
| `POST /api/admin/maintenance-block` | Block facility window | Lists overlaps (`409`) or displaces atomically (`201`) |
| `GET /api/admin/audit-logs` | Recent immutable audit events | Shows `23P01` rejections, overrides, sweeps |

---

## 4. Honest Limits, Trade-Offs & 10× Scaling Plan

- **Database consistency ≠ physical compliance:** `EXCLUDE USING gist` prevents double-booked *rows*, not players overstaying on a court. Real rollout requires staff QR check-in + no-show release policy.
- **GiST write contention under flash crowds:** Plain `INSERT` raising `23P01` causes lock-wait spikes if hundreds of students hit a newly opened slot simultaneously. At 10× scale, switch to `INSERT ... ON CONFLICT DO NOTHING` (handling `idempotency_key` separately), staggered slot release windows, and per-user rate limits.
- **Sweeper lag on free serverless tiers:** Between cron ticks, expired holds rely on opportunistic clearing inside `POST /api/bookings`. At 10× scale, schedule `pg_cron` every 15–60 seconds.
- **Social split-brain risk:** If an admin confirms a booking over WhatsApp DM without entering it in SlotLock, the DB and reality diverge. Governance rule: **unlogged DMs do not hold inventory**.

---

## 5. Setup & Run Locally

### Option A: Cloud PostgreSQL (Neon or Supabase — fastest)
1. Create a free PostgreSQL database on [Neon](https://neon.tech) or [Supabase](https://supabase.com) (both support `btree_gist`).
2. Copy `.env.example` to `.env.local` and paste your `DATABASE_URL`.
3. Install dependencies, initialize schema + seed data, and start the dev server:

```bash
npm install
npm run db:setup
npm run dev
```

### Option B: Local Docker Compose
```bash
docker compose up -d
cp .env.example .env.local
npm install
npm run dev
```
*(Docker automatically executes `src/db/schema.sql` and `src/db/seed.sql` on first boot.)*

### Verify Race Conditions from CLI
```bash
BASE_URL=http://localhost:3000 CONCURRENCY=8 npm run test:race
```
Expected result: **1 × `201 Created`**, **7 × `409 Conflict (SQLSTATE 23P01)`**, **0 unexpected**.

### Deploy to Vercel
1. Push this repo to GitHub.
2. Import into [Vercel](https://vercel.com), set environment variables (`DATABASE_URL`, `SESSION_SECRET`, `DEMO_MODE=true`, `NEXT_PUBLIC_DEMO_MODE=true`, `NEXT_PUBLIC_APP_URL`).
3. Run `DATABASE_URL="your-neon-url" npm run db:setup` once against production Postgres.

---

## 6. Demo Accounts & Sample Data

All users and bookings in `src/db/seed.sql` are **100% synthetic sample data** (zero real student personal data):

- **Student:** `student@example.org` (*Aarav Kulkarni*)
- **Club Rep:** `clubrep@example.org` (*Diya Nair*)
- **Admin:** `admin@example.org` (*Sports Complex Admin*)

Use the 1-click **Student / Club / Admin** toggle in the top-right header to test role-gated actions immediately.

---

## 7. Open-Source Credits & AI Tool Disclosure

### Open-Source Libraries
- [Next.js](https://nextjs.org/) (MIT)
- [React](https://react.dev/) (MIT)
- [Tailwind CSS](https://tailwindcss.com/) (MIT)
- [node-postgres (`pg`)](https://node-postgres.com/) (MIT)
- [Zod](https://zod.dev/) (MIT)
- [Lucide React](https://lucide.dev/) (ISC)
- [PostgreSQL](https://www.postgresql.org/) & `btree_gist` extension (PostgreSQL License)

### AI Tool Disclosure
In accordance with the Lambda Hackathon rules, **AI coding assistance (Google Antigravity / Gemini)** was used to accelerate scaffolding, schema/API boilerplate, UI components, and documentation drafts. All database constraints, API behavior, concurrency guarantees, and code structure were reviewed for correctness and are verified via `tsc`, `next build`, the in-app **Edge-Case Lab**, and `scripts/test-concurrency.mjs`.
