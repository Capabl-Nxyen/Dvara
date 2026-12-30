<p align="center">
  <img src="reya/public/dvara-logo.png" alt="Dvara — Room & Key Custody" width="240" />
</p>

<h3 align="center">Every campus room. Tracked to the key.</h3>

<p align="center">
  Built for <strong>Lambda Hackathon (Elan &amp; nVision, IIT Hyderabad)</strong> — <em>Theme: "Beyond the Group Chat: replacing campus workflows that run on WhatsApp groups and Google Forms."</em>
</p>

<p align="center">
  <strong>Live App:</strong> <em>Add Vercel Deployment URL</em> &nbsp;·&nbsp;
  <strong>Demo Video (2–5 min):</strong> <em>Add Demo Video Link</em>
</p>

---

## 1. The Problem & Why Current Tools Fail

Every college club or student team booking a classroom or auditorium at **IIT Hyderabad** currently navigates a fragmented chain of **Google Forms, WhatsApp groups, email threads, and paper key registers**:

| What Happens Today | Why It Fails | How Dvara Fixes It |
| :--- | :--- | :--- |
| Students ask in WhatsApp groups or check static sheets | Zero live visibility into which room is free right now | **3D IITH Campus Map** + **Door QR Signs** (`/room/[slug]`, `/scan`) show live status without installing an app |
| Two clubs submit Google Forms for the same slot | Double-bookings are only discovered at the classroom door | **PostgreSQL `EXCLUDE USING gist`** on `tstzrange` rejects overlapping bookings at the database layer (`23P01`) |
| Chasing faculty on WhatsApp / email for signatures | Requests stall indefinitely while blocking the room | **Timed Approval Holds** auto-expire if unanswered, plus 1-tap **Copy WhatsApp Nudge** & passwordless `/approve/[token]` links |
| Paper key register at the Security Desk | Keys go missing, no-shows hog rooms, messy rooms go untracked | **6-Digit Key Handover** (`-15 / +20 min` window), **20-min No-Show Release**, and **Clean / Messy Return Logging** |

---

## 2. System Architecture

```mermaid
flowchart LR
  subgraph Public["Public & Walk-In Layer"]
    Home["/ (Video Hero + 3D IITH Map)"]
    Scan["/scan (Room Directory & Print Door QR)"]
    Door["/room/[slug] (Read-Only Door Sign)"]
  end

  subgraph Portals["Role-Based Portals (App Router)"]
    Login["/login (Student · Faculty · Security)"]
    Student["/rooms & /bookings (Book + 6-Digit Pass)"]
    Faculty["/requests (1-Card Approve / Reject)"]
    Desk["/desk (EN / HI / TE 0–9 Keypad)"]
    Admin["/admin (Overrides, Reissue & Audit Log)"]
  end

  subgraph Backend["API & PostgreSQL Core"]
    API["Next.js Route Handlers + Zod Validation"]
    Lock["EXCLUDE USING gist + SELECT ... FOR UPDATE"]
    DB[("PostgreSQL 16 + Audit Logs")]
  end

  Public --> API
  Login --> Portals
  Portals --> API
  API --> Lock --> DB
```

### Key Custody State Machine (`src/lib/state-machine.ts`)

```mermaid
stateDiagram-v2
  [*] --> held : Student requests slot (DB range locked)
  held --> confirmed : Faculty approves (6-digit code issued)
  held --> rejected : Faculty rejects with reason
  held --> expired : Approval SLA window elapsed
  held --> cancelled : Student cancels
  confirmed --> key_out : Security verifies 6-digit code
  confirmed --> no_show : 20 min past start without pickup (+1 strike)
  confirmed --> cancelled : Student cancels
  confirmed --> displaced : Admin maintenance override
  key_out --> returned : Guard logs Fine / Not cleaned / Damaged
```

---

## 3. Handling the Messy Parts (Edge Cases & Trade-Offs)

1. **Race Conditions & Double-Bookings:**
   - Enforced at the database level via `EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, effective_until) WITH &&)` for `held`, `confirmed`, `key_out`, and `maintenance`.
   - Student quota (`max 2 open requests`) is enforced inside the insert transaction after `SELECT ... FOR UPDATE` on the `users` row.
2. **Unresponsive Faculty & Partial Adoption:**
   - Students don't need to wait forever: pending holds auto-expire before the event, and students get a pre-filled **Copy WhatsApp Nudge** button with a signed, bot-safe `/approve/[token]` link (never auto-approves on `GET` link previews).
3. **No-Shows & Room Condition Accountability:**
   - **20-min Pickup Window:** Unclaimed keys are lazily marked `no_show`, the slot is freed, and **1 strike** is issued.
   - **3 Strikes in 30 Days:** Pauses new room requests for **7 days** (Admin can clear strikes with an audit-logged reason).
   - **Return Inspection:** Security Desk logs `Fine`, `Not cleaned`, or `Damaged` upon key return.
4. **People Who Never Open the App:**
   - Every room has a permanent read-only **Door Sign** (`/room/[slug]`) and printable **Door QR Plaque** (`/scan`) showing `FREE` or `IN USE` + next scheduled slot (zero student PII exposed).
5. **Honest Limitations:**
   - Uses demo personas (`/login`) rather than live IITH CAS/LDAP SSO.
   - Notifications use in-app polling + manual WhatsApp/email nudges instead of a paid institutional SMS gateway.
   - At 10× scale, `POST /api/admin/sweep` should move from lazy read-time checks to a scheduled worker cron, and Three.js assets can be code-split/cached via CDN.

---

## 4. Screens & Role Workflows

| Route | Who Uses It | Purpose |
| :--- | :--- | :--- |
| `/` | Public | Full-bleed campus video hero, **3D IITH Architectural Cutaway** (bookable pins + 15-block Geospatial Feed), Door QR showcase, How It Works, and Fair-Use Rules |
| `/scan` | Walk-in Students | Searchable IITH room directory with **Print Door QR** poster modal and `/room/[slug]` links |
| `/room/[slug]` | Hallway / Door | High-contrast read-only Door Sign (`FREE` / `IN USE` + today's schedule) |
| `/login` | Demo Judges / Users | Split-screen role switcher (**Student**, **Faculty**, **Security Guard**) with 1-click demo credential fill |
| `/rooms` | Student / Faculty | Official **Convention Centre (CCE)** & **Lecture Hall Complex (LHC)** register, 7-day & seat/AV/time filters, hourly timeline strips, and sticky **3D Campus Mini-Map** + booking drawer |
| `/bookings` | Student | 4-stage stepper (`Requested → Faculty Approved → Key Collected → Returned & Clean`), **6-Digit Handover Pass** (`482 · 910`), 20-min pickup countdown, and **Copy WhatsApp Nudge** |
| `/requests` & `/faculty` | Faculty | 5-second mobile-friendly **Pending / Decided** approval queue with 1-tap **Approve** (issues 6-digit code) and **Reject** |
| `/desk` | Security Guard | Kiosk terminal with **English / हिन्दी / తెలుగు** toggle, `0–9` touch/keyboard keypad, ID verification card, and **Active Keys Out** return check |
| `/admin` | Room Office | Key code reissue after 5 wrong attempts, strike clearing, maintenance blocks, and immutable audit log |

---

## 5. Tech Stack, Libraries & AI Tools Disclosure

- **Framework & Language:** Next.js `15.5.31` (App Router), React `19.1.0`, TypeScript `5.9.2`
- **Styling & Typography:** Tailwind CSS `v4`, `Atkinson Hyperlegible Next` (`next/font/google`)
- **3D Spatial Map:** `three` (`Three.js` + `OrbitControls`)
- **Backend & Validation:** PostgreSQL `16` (`pg` + `btree_gist`), `zod` `4.1.11`
- **Tooling & Icons:** `lucide-react`, `tsx`, `sharp` (transparent logo asset processing)
- **AI Coding Tools Disclosure:** AI coding assistants (Antigravity / Gemini) were used during development for UI/UX iteration, Three.js campus geometry structuring, and TypeScript refactoring, in compliance with Lambda Hackathon Section 7 rules.

---

## 6. Local Setup & Running Tests

```bash
git clone https://github.com/Capabl-Nxyen/Dvara.git
cd Dvara/reya
cp .env.example .env.local   # Configure DATABASE_URL, SESSION_SECRET, DEMO_MODE=true
npm install
npm run db:setup             # Applies schema.sql + seed.sql (requires running PostgreSQL)
npm run dev                  # Open http://localhost:3000
```

> **Offline Frontend Preview:** If PostgreSQL is not running locally, the frontend portals (`/`, `/login`, `/rooms`, `/bookings`, `/requests`, `/desk`, `/scan`, `/campus`) automatically use a synchronized local demo fallback so every workflow can still be previewed.

### Verification & Concurrency Tests

```bash
# TypeScript check
npm run typecheck

# Pure unit tests (state machine, hold expiry, strike guardrails, cost estimate)
npx tsx --test tests/unit.test.mjs

# Live PostgreSQL concurrency & guardrail suite (requires running server + DB)
BASE_URL=http://localhost:3000 node scripts/test-concurrency.mjs
```
