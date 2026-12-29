# SlotLock — Lecture-Hall Room Register

> Built for **Lambda Hackathon (Elan & nVision, IIT Hyderabad)** — *Theme: "Beyond the Group Chat: replacing the campus workflows that run on WhatsApp groups and Google Forms."*

SlotLock replaces paper forms, email chains, and WhatsApp follow-ups for **booking a lecture-hall classroom for a club or student event — from request through faculty approval, key pickup at Security Desk, and room-condition return**.

Modelled on the real **Form for Room booking** workflow: student, roll number, department, room, date and time, purpose, mandatory faculty-in-charge recommendation, ID-card key handover at Security Desk, and penalties when a room is returned dirty or a key is lost.

---

## 1. Rooms & Roles

**7 lecture-hall rooms** (synthetic demo inventory):
`LH-1` (120, projector) · `LH-2` (120, projector) · `LH-3` (60, projector) · `LH-4` (60) · `LH-5` (40, projector) · `LH-6` (40) · `Seminar Hall` (200, projector)

**4 demo roles** (1-tap switcher in top bar, synthetic `@example.org` emails only):
- **Student:** `student@example.org` (*Aarav Kulkarni*, `CS23BTECH1101`)
- **Faculty in charge:** `faculty@example.org` (*Dr. Kavita Rao*) — sees **only** requests naming her *(a second faculty `faculty2@example.org` is seeded to prove isolation)*
- **Security desk:** `security@example.org`
- **Admin:** `admin@example.org` (*Room Office*)

---

## 2. The End-to-End Workflow

1. **Request (`held`):** Student taps a room or free-range chip on the 8 am–10 pm ribbon, fills purpose/faculty/roll no/AV, sees live **cost estimate**, and submits. Approval hold expires after **24 h or 2 h before start**, whichever is sooner.
2. **Faculty approval (`confirmed` or `rejected`):** Faculty sees only requests naming them. Student sees countdown + `wa.me` / `mailto:` **Nudge** link (deep-linking to `/requests?focus=<id>`, requiring faculty login).
3. **Key custody (`key_out` → `returned`):** Approval issues a **6-digit key code** valid from `start - 15 min` to `start + 20 min`. At `/desk`, Security enters the code on a numeric keypad:
   - **5 wrong codes** lock the code (Admin can reissue).
   - **No pickup 20 min after start** → lazily marked `no_show`, slot freed, **1 strike** issued.
   - **Not back 15 min after end** → flagged **Overdue** and warns the next booking for that room.
   - **Take key back** records room condition: `Fine` / `Not cleaned` / `Damaged` (+ optional note). Dirty or damaged returns issue a strike automatically.
4. **Guardrails:**
   - **Max 2 open requests per student**, enforced after `SELECT ... FOR UPDATE` on the `users` row inside the insert transaction.
   - **3 strikes in 30 days** pauses new requests for 7 days. Admin can clear a strike with a reason (audit-logged).
   - `POST /api/admin/reset-demo` requires **`DEMO_MODE === 'true'` AND an admin session**.
5. **Cost estimate** (`src/lib/cost.ts`, labelled `estimate`):
   - **Working days:** hours after 5 pm IST × ₹217 (attender) + ₹317/hr if AV needed.
   - **Sat/Sun:** ₹1,736/day + ₹2,536/day if AV needed.
6. **Single state machine** (`src/lib/state-machine.ts`):
   - `held` → `confirmed | rejected | expired | cancelled`
   - `confirmed` → `key_out | no_show | cancelled | displaced`
   - `key_out` → `returned`
   - Only `held`, `confirmed`, `key_out`, and `maintenance` block a slot in PostgreSQL's `EXCLUDE USING gist` constraint.

---

## 3. Screens

- **`/` (Rooms):** 7-day strip, rooms as rows, 8 am–10 pm ribbon with patterns + words (`Free`, `Pending`, `Booked`, `Blocked`), free-range chips, and bottom request sheet with 30-min steppers and live cost estimate.
- **`/bookings` (My bookings):** Standing summary (`open requests x/2`, `strikes x/3`), room pass with 56 px room number, 4-step progress line, brass key code, `.ics` calendar export (30-min reminder), nudge buttons, and overdue warnings.
- **`/requests` (Faculty):** Pending requests naming the logged-in faculty member, with Approve and Reject (reason choices).
- **`/desk` (Security):** High-legibility handover list, touch numeric keypad, and full-width `Give key` / `Take key back` buttons.
- **`/admin` (Room Office):** Locked key reissue, strike clearing with reason, room maintenance blocking, `Reset demo data`, and immutable audit log.
- **`/lab` (footer link only):** Live interactive checks for overlap race, quota race, key lockout/reissue, lazy no-show release, lazy expiry, and cost estimate.

---

## 4. Architecture & Docs

- **Stack:** Next.js 15.5.31 (App Router, TypeScript), Tailwind CSS v4, Atkinson Hyperlegible Next (`next/font/google`), PostgreSQL (`pg` + `btree_gist`), Zod. Zero extra dependencies.
- **Design decisions:** See [docs/DECISIONS.md](docs/DECISIONS.md) (6 decisions, trade-offs, and 10× failure modes).
- **Project report:** See [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md).

---

## 5. Strike Rules

Exactly **3 events** issue a strike (visible on the student's pass with reason and desk note):
1. **No-show** — approved booking whose key is not picked up within 20 min of start.
2. **Not cleaned** — key returned with room condition `Not cleaned`.
3. **Damaged** — key returned with room condition `Damaged`.

No strike is issued on `Fine` returns, cancellations, faculty rejections, approval expiry, maintenance displacement, or wrong-code lockouts. **3 uncleared strikes in 30 days** pause new requests for **7 days after the 3rd (latest) strike**. Admin can clear a strike with a reason (audit-logged).

---

## 6. Local Setup (Fresh Clone)

```bash
git clone <your-repo-url>
cd slotlock
cp .env.example .env.local   # Set DATABASE_URL (Neon/Supabase/Docker), SESSION_SECRET, DEMO_MODE=true
npm install
npm run db:setup             # Applies schema.sql + 7-room relative-to-now seed.sql
npm run dev                  # Open http://localhost:3000 (or add -p 3005)
```

*(Note: in `DEMO_MODE=true`, the first request of a new IST day automatically refreshes demo fixtures under an advisory lock. `POST /api/admin/reset-demo` always requires `DEMO_MODE=true` AND an admin session.)*

### Tests
```bash
# Pure unit tests (cost estimate, state machine, key windows, hold expiry, strike guardrails)
npx tsx --test tests/unit.test.mjs

# Live concurrency & guardrail tests (quota race, overlap race, no-show, reset gate)
BASE_URL=http://localhost:3005 node scripts/test-concurrency.mjs

# Full 11-step HTTP workflow walkthrough (SQL shifts time inside test script only)
BASE_URL=http://localhost:3005 node scripts/walk-workflow.mjs
```

---

## 7. Credits & AI Tools Used

### Libraries & Font
- **Next.js 15.5.31** (MIT) — App Router, route handlers, `next/font`
- **React 19.1 / React DOM 19.1** (MIT)
- **pg (`node-postgres`)** (MIT) — PostgreSQL driver & transactions
- **Zod** (MIT) — request payload validation
- **Lucide React** (ISC) — icon package
- **Tailwind CSS v4 / `@tailwindcss/postcss`** (MIT)
- **TypeScript 5.9**, **tsx 4.20**, `@types/node`, `@types/pg`, `@types/react`, `@types/react-dom` (MIT / Apache-2.0)
- **PostgreSQL 15+ & `btree_gist`** (PostgreSQL License)
- **Atkinson Hyperlegible Next** font by Braille Institute (SIL Open Font License 1.1)

### AI Tools Used
- **Google Antigravity (Gemini Helium)** — generated and refined the application code, PostgreSQL schema, API routes, mobile-first UI, unit/integration test scripts, and documentation drafts.
- **Claude** — used for planning and review prompts.

All database invariants, concurrency guarantees, and workflow rules are enforced deterministically in PostgreSQL/TypeScript and verified via automated unit tests, live concurrency tests, and the 11-step HTTP walkthrough.
