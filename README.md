# Dvara — Lecture-Hall Room Register

> **Live app:** _Paste your Vercel URL here after deploying_ · **Demo video:** _Paste your Google Drive video link here_  
> Built for **Lambda Hackathon (Elan & nVision, IIT Hyderabad)** — *Theme: "Beyond the Group Chat: replacing the campus workflows that run on WhatsApp groups and Google Forms."*

Dvara replaces paper forms, email chains, and WhatsApp follow-ups for **booking a lecture-hall classroom for a club or student event — from request through faculty approval (no login required via signed link), key pickup at Security Desk, and room-condition return**.

| Desktop room register (1366 px) | Student key-tag pass (360 px) | Public door sign (`/room/LH-3`) |
| :---: | :---: | :---: |
| ![Room register on laptop](docs/screens/after/home-1366.png) | ![Room booking pass on phone](docs/screens/after/bookings-360.png) | ![Public classroom door sign](docs/screens/after/door-lh3-1366.png) |

---

## For Judges

Open the live link and follow the slim **guide strip** right under the top demo bar:

> **Try the whole flow:** `1 Request a room` → `2 Approve it` → `3 Give the key` → `4 Take it back`

Each step switches to the right demo persona (Step 2 switches to the **exact faculty member named in your request**; Step 3 uses your booking if its pickup window is open, otherwise the seeded `LH-5` sample and says which). You can close the strip and bring it back from **Show guide** in the footer.

- **Sample data refresh:** Demo fixtures are relative strictly to `now()` and automatically reset on the first request of a new IST day **or after 60 idle minutes** (under a PostgreSQL advisory lock). `POST /api/admin/reset-demo` remains strictly admin-only (`DEMO_MODE === 'true'` + admin session).
- **Door sign (no login, read-only):** Open `/room/LH-3` (or click **Door sign** inside any room's request panel) to see a large status headline (`Free until 10:00 pm`, `In use until ...`, `Blocked until ...`) and today's next 3 bookings (time and purpose only — zero names, roll numbers, or emails).
- **Edge-case proofs:** Click **Edge-case lab** in the footer (`/lab`) to fire real overlap races (`23P01`), quota races (`SELECT ... FOR UPDATE`), 5-wrong-code key lockout + admin reissue, lazy no-show release, and cost estimates against live Postgres.

---

## 1. Rooms & Demo Personas

**7 lecture-hall rooms** (synthetic demo inventory):
`LH-1` (120, projector) · `LH-2` (120, projector) · `LH-3` (60, projector) · `LH-4` (60) · `LH-5` (40, projector) · `LH-6` (40) · `Seminar Hall` (200, projector)

**5 demo personas** (1-tap **Switch** in the top bar; synthetic `@example.org` emails only):
- **Student:** `student@example.org` (*Aarav Kulkarni*, `CS23BTECH1101`)
- **Faculty in charge:** `faculty@example.org` (*Dr. Kavita Rao*) and `faculty2@example.org` (*Dr. Rohan Menon*) — each sees **only** requests naming them
- **Security desk:** `security@example.org`
- **Admin:** `admin@example.org` (*Room Office*)

---

## 2. The End-to-End Workflow

1. **Request (`held`):** Student taps a room row or free-range chip on the 8 am–10 pm ribbon, fills purpose/faculty/roll no/AV, sees live **cost estimate**, and submits. Approval hold expires at `min(start, max(requested + 30 min, min(requested + 24 h, start - 2 h)))`.
2. **Faculty approval (`confirmed` or `rejected`):** Faculty sees only requests naming them. Students can send a **signed, expiring passwordless approval link** (`/approve/<token>`, safe against link-preview bots — never auto-approves on `GET`) via WhatsApp, email, or `Copy link`, or use the logged-in `/requests` inbox.
3. **Key custody (`key_out` → `returned`):** Approval issues a **6-digit key code** valid from `start - 15 min` to `start + 20 min`. At `/desk`, Security uses the touch or physical keyboard numeric keypad with **English / हिन्दी / తెలుగు** labels and bold green/red confirmation banners showing room + student before handover:
   - **5 wrong codes** lock the code (Admin can reissue).
   - **No pickup 20 min after start** → lazily marked `no_show`, slot freed, **1 strike** issued.
   - **Not back 15 min after end** → flagged **Overdue** and warns the next booking for that room.
   - **Take key back** records room condition: `Fine` / `Not cleaned` / `Damaged` (+ optional note).
4. **Guardrails:**
   - **Max 2 open requests per student**, enforced after `SELECT ... FOR UPDATE` on the `users` row inside the insert transaction.
   - **3 strikes in 30 days** pause new requests for **7 days after the 3rd (latest) strike**. Admin can clear a strike with a reason (audit-logged).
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

- **`/` (Rooms):** 7-day strip fitting on laptop without scrolling, room rows with 8 am–10 pm pattern + word ribbons, free-range chips, sticky 400 px request panel on laptop / bottom sheet on phone.
- **`/bookings` (My bookings):** Standing summary (`open requests x/2`, `strikes x/3`), 2-column room passes (`max-w-[420px]`) with 56 px room number, 4-step progress line, brass key code, `.ics` export (UTC `DTSTART` + 30-min alarm), nudge buttons, overdue warnings, and strike reason/note.
- **`/requests` (Faculty):** One row per pending request naming the logged-in faculty member, with right-aligned `Approve` and `Reject` (preset reason choices).
- **`/desk` (Security):** Split handovers left / numeric keypad right (supports physical `0–9`, `Backspace`, `Enter`, `Esc`), full-width `Give key` / `Take key back` buttons.
- **`/admin` (Room Office):** Locked key reissue, strike clearing with reason, room maintenance blocking, `Reset demo data`, and immutable audit log.
- **`/room/[slug]` (Door sign):** No-login read-only hallway status display; refreshes every 30 s while visible, stops after 30 min with `Tap to refresh`.
- **`/lab` (footer link only):** Live interactive edge-case proofs against PostgreSQL.

---

## 4. Strike Rules

Exactly **3 events** issue a strike (visible on the student's pass with reason and desk note):
1. **No-show** — approved booking whose key is not picked up within 20 min of start.
2. **Not cleaned** — key returned with room condition `Not cleaned`.
3. **Damaged** — key returned with room condition `Damaged`.

No strike is issued on `Fine` returns, cancellations, faculty rejections, approval expiry, maintenance displacement, or wrong-code lockouts. **3 uncleared strikes in 30 days** pause new requests for **7 days after the 3rd (latest) strike**. Admin can clear a strike with a reason (audit-logged).

---

## 5. Architecture & Design Decisions

- **Stack:** Next.js 15.5.31 (App Router, TypeScript), Tailwind CSS v4, Atkinson Hyperlegible Next (`next/font/google`), PostgreSQL (`pg` + `btree_gist`), Zod. Zero extra dependencies.
- **Decisions & 10× scaling:** See [docs/DECISIONS.md](docs/DECISIONS.md) (11 decisions, trade-offs, and failure modes).
- **Code tour & review checklist:** See [docs/CODE_TOUR.md](docs/CODE_TOUR.md) and [docs/REVIEW.md](docs/REVIEW.md).
- **Project report:** See [docs/PROJECT_REPORT.md](docs/PROJECT_REPORT.md).

---

## 6. Local Setup (Fresh Clone)

```bash
git clone https://github.com/VaishnaviPatil-gif/Dvara.git
cd Dvara
cp .env.example .env.local   # Set DATABASE_URL (Neon/Supabase/Docker), SESSION_SECRET, DEMO_MODE=true
npm install
npm run db:setup             # Applies schema.sql + 7-room relative-to-now seed.sql
npm run dev                  # Open http://localhost:3000 (or add -p 3005)
```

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
- **Google Antigravity (Gemini Helium)** — wrote and updated the application code, PostgreSQL schema (`btree_gist` exclusion constraint, `notices` outbox), API routes, mobile-first and laptop UI, unit/integration/walkthrough test scripts, and documentation.
- **Claude** — used for planning prompts and task breakdowns.

### How Changes Were Checked
Every change was verified using automated checks rather than manual code audits:
- **Unit tests** (`npx tsx --test tests/unit.test.mjs`) — cost estimator, state machine (10 allowed moves), key windows, short-notice hold expiry, strike guardrails, and notice key-code redaction / webhook payload shape.
- **HTTP end-to-end walkthrough** (`scripts/walk-workflow.mjs`) — logs in as each role against a live server and verifies request, faculty isolation, approval, key handover, dirty return strike, 5-wrong-code lockout + reissue, rejection, expiry, overdue warning, 3-strike suspension + clear, `.ics` export, and admin room move / release.
- **Concurrency & guardrail tests** (`scripts/test-concurrency.mjs` and `scripts/test-overrides-notices.mjs`) — 8-way overlap race (`1×201 + 7×409`), 2-way quota race (`1×201 + 1×409`), 2-way parallel room-move race (`1×200 + 1×409`), RBAC `403` checks, rolled-back `23P01` leaving zero notices, failing webhook resilience, and zero 6-digit codes in notices.
- **Lighthouse mobile audits** — verified `/` (`a11y 100 · seo 100`), `/bookings` (`a11y 100 · seo 100`), `/desk` (`a11y 100 · seo 100`), and `/room/LH-3` (`perf 100 · a11y 100 · seo 100`).
