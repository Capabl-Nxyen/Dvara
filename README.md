<p align="center">
  <img src="public/dvara-logo.png" alt="Dvara — Room & Key Custody" width="240" />
</p>

<h3 align="center">Every campus room. Tracked to the key.</h3>

<p align="center">
  Built for <strong>Lambda Hackathon (Elan &amp; nVision, IIT Hyderabad)</strong><br />
  <em>Theme: "Beyond the Group Chat: replacing campus workflows that run on WhatsApp groups and Google Forms."</em>
</p>

<p align="center">
  <strong>Live App:</strong> <a href="https://dvara-seven.vercel.app">https://dvara-seven.vercel.app</a> &nbsp;·&nbsp;
  <strong>Demo Video (2–5 min):</strong> <em>Add Demo Video Link</em>
</p>

<p align="center">
  <img src="docs/screens/after/hero-1440.png" alt="Dvara Landing Hero — Every campus room. Tracked to the key." width="100%" />
</p>

---

## For Judges (60-Second Walkthrough)

1. Open the app and click **Portal Login** → choose **Student**, **Faculty**, or **Security Guard** → click **Fill Demo Credentials** → **Sign in**.
2. **Student (`/rooms` → `/bookings`):** pick a seeded room (`LH-1`–`LH-6`, `Seminar Hall`), choose a free slot, submit a request (creates a timed `held` lock in PostgreSQL).
3. **Faculty (`/requests` or `/approve/[token]`):** approve the request to issue a 6-digit Security Desk key code (or reject with a reason to free the slot immediately).
4. **Security Guard (`/desk`):** enter the 6-digit code on the `EN / HI / TE` keypad to hand over the physical key (`key_out`), then log return condition (`Fine` / `Not cleaned` / `Damaged`).
5. **Door Sign (`/room/lh-3`):** open with no login to see live hallway availability with zero student PII.
6. **Edge Cases & Admin (`/admin`, `/lab`):** reissue locked codes after 5 wrong tries, move bookings between rooms atomically, release bookings (`displaced`), clear strikes, and inspect the audit log.

> Sample data is completely synthetic (`@example.org`). Demo data automatically refreshes after 60 idle minutes in `DEMO_MODE`.

---

## 1. The Problem & Why Current Tools Fail

Booking a lecture hall for a club or student event at **IIT Hyderabad** currently spans **Google Forms, WhatsApp groups, email threads, and paper key registers**:

| What Happens Today | Why It Fails | How Dvara Fixes It |
| :--- | :--- | :--- |
| Students ask in WhatsApp groups or check static sheets | Zero live visibility into which room is free right now | **3D IITH Campus Map** + read-only **Door Signs** (`/room/[slug]`, `/scan`) show live status without installing an app |
| Two clubs submit Google Forms for the same slot | Double-bookings are only discovered at the classroom door | **PostgreSQL `EXCLUDE USING gist`** on `tstzrange` rejects overlapping bookings at the database kernel (`23P01 → 409`) |
| Chasing faculty on WhatsApp / email for signatures | Requests stall indefinitely while blocking peak slots | **Timed Approval Holds** auto-expire if unanswered, plus 1-tap **WhatsApp Nudge** & bot-safe `/approve/[token]` signed links |
| Paper key register at the Security Desk | Keys go missing, no-shows hog rooms, messy rooms go untracked | **6-Digit Key Handover** (`-15 / +20 min` window), **20-min No-Show Auto-Release**, and **Clean / Not Cleaned / Damaged** return logs |

---

## 2. Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screens/after/login-1440.png" alt="Portal Login with validated demo credentials" />
      <br /><sub><strong>Portal Login (/login)</strong> — validated demo sign-in for Student, Faculty &amp; Security</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screens/after/rooms-1440.png" alt="Room Register with 7 seeded rooms and 3D Campus Map" />
      <br /><sub><strong>Room Register (/rooms)</strong> — LH-1–LH-6, Seminar Hall &amp; 3D mini-map</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screens/after/bookings-1440.png" alt="Student Bookings and Strike Appeals" />
      <br /><sub><strong>My Bookings (/bookings)</strong> — real quota, passes, strikes &amp; appeal links</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screens/after/requests-1440.png" alt="Faculty Approval Queue" />
      <br /><sub><strong>Faculty Queue (/requests)</strong> — scoped requests with Approve / Reject</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screens/after/desk-1440.png" alt="Security Desk Keypad Terminal" />
      <br /><sub><strong>Security Desk (/desk)</strong> — EN / HI / TE 6-digit keypad &amp; active keys out</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/screens/after/door-lh3-1440.png" alt="Live Door Sign for LH-3" />
      <br /><sub><strong>Door Sign (/room/lh-3)</strong> — read-only hallway status, zero PII</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="docs/screens/after/scan-1440.png" alt="Door QR Directory" width="75%" />
      <br /><sub><strong>Door QR Directory (/scan)</strong> — printable hallway plaques &amp; direct room links</sub>
    </td>
  </tr>
</table>

---

## 3. System Architecture

```mermaid
flowchart LR
  subgraph Public["Public & Walk-In Layer"]
    Home["/ (Video Hero + 3D IITH Map)"]
    Scan["/scan (Room Directory & Print Door QR)"]
    Door["/room/[slug] (Read-Only Door Sign)"]
  end

  subgraph Portals["Role-Based Portals (App Router)"]
    Login["/login (Validated Demo Credentials)"]
    Student["/rooms & /bookings (Book + 6-Digit Pass)"]
    Faculty["/requests & /approve/[token] (Approve / Reject)"]
    Desk["/desk (EN / HI / TE 0–9 Keypad)"]
    Admin["/admin (Overrides, Reissue & Audit Log)"]
  end

  subgraph Backend["API & PostgreSQL Core"]
    API["Next.js Route Handlers + Zod Validation"]
    Lock["EXCLUDE USING gist + Advisory Locks + FOR UPDATE"]
    DB[("PostgreSQL 16+ (Neon) + Notices Outbox")]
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
  held --> displaced : Admin release override
  confirmed --> key_out : Security verifies 6-digit code
  confirmed --> no_show : 20 min past start without pickup (+1 strike)
  confirmed --> cancelled : Student cancels
  confirmed --> displaced : Admin release override
  key_out --> returned : Guard logs Fine / Not cleaned / Damaged
```

Only `held`, `confirmed`, `key_out`, and `maintenance` block a slot. Every transition is executed inside a transaction and audit-logged.

---

## 4. Handling the Messy Parts (Edge Cases & Trade-Offs)

1. **Race Conditions & Double-Bookings:**
   - Enforced inside PostgreSQL via `EXCLUDE USING gist (room_id WITH =, tstzrange(starts_at, effective_until, '[)') WITH &&)` alongside sorted `pg_advisory_xact_lock` locks.
   - Student quota (`max 2 open requests`) is checked after `SELECT ... FOR UPDATE` on the `users` row inside the same insert transaction.
   - Idempotency keys are scoped to the user; 8 parallel retries with the same key return `1×201 + 7×200` for one booking ID (reusing a key on a different room returns `409 IDEMPOTENCY_KEY_REUSED`).
2. **Unresponsive Faculty & Link Preview Safety:**
   - Hold expiry clamps cleanly for short-notice requests: `min(start, max(requested + 30 min, min(requested + 24 h, start - 2 h)))`.
   - Passwordless `/approve/[token]` links are HMAC-signed, scoped strictly to the faculty notice (`403` for the requesting student), read-only on `GET` (so WhatsApp/Slack link previews never trigger approval), and idempotent on `POST`.
3. **No-Shows, Strikes & Key Custody:**
   - **20-min Pickup Window:** Unclaimed keys lazily transition to `no_show`, free the slot, and issue **1 strike**.
   - **5 Wrong Codes:** Code locks automatically (`KEY_CODE_LOCKED`); Admin can reissue a fresh code with an audit entry.
   - **3 Strikes in 30 Days:** Pauses new requests for **7 days** (lifted 7 days after the 3rd strike; Admin can clear strikes with a mandatory reason).
   - **Return Inspection:** `Not cleaned` / `Damaged` logs a desk note and strike on the student's pass, with prefilled appeal links.
4. **Transactional Notices Outbox:**
   - Notices are inserted inside the same transaction as the state change (rolled-back requests leave 0 notices), never contain 6-digit key codes, and optionally deliver via `NOTIFY_WEBHOOK_URL` using `after()`.
5. **No Fake Offline Fallbacks:**
   - Every screen reflects real database truth. If an API call fails, the UI renders a clear error message with a **Retry** button — never fabricated bookings, fake badge minimums, or invented key codes.
6. **Honest Limits (see [docs/DECISIONS.md](docs/DECISIONS.md)):**
   - **Demo sign-in instead of college SSO:** `/login` uses validated demo personas (`@example.org`) rather than live IITH CAS/LDAP SSO.
   - **Sample data resets when idle:** In `DEMO_MODE`, the first request after **60 idle minutes** automatically resets the database back to the clean seeded state under a Postgres advisory lock.
   - **Walking into a room without booking:** Database constraints prevent double-*bookings* in Postgres, not physical squatting. Someone using a room without a booking is handled by Security Desk ID verification during key handover, the public Door Sign (`/room/[slug]`) showing who actually holds the slot, and Admin override/audit logs.
   - **Free-tier compute protection:** Door sign polling pauses after 30 minutes (with a manual refresh button) to protect Neon free-tier compute.

---

## 5. Seeded Rooms & Routes

Dvara seeds **7 real lecture-hall rooms**: `LH-1`, `LH-2`, `LH-3`, `LH-4`, `LH-5`, `LH-6`, and `Seminar Hall`. Unknown `/room/<slug>` URLs return a real HTTP `404`.

| Route | Who Uses It | Purpose |
| :--- | :--- | :--- |
| `/` | Public | Full-bleed anime campus video hero, **3D IITH Architectural Map**, Door QR showcase, How It Works, and Fair-Use Rules |
| `/scan` | Walk-in Students | Searchable room directory with printable Door QR poster modal |
| `/room/[slug]` | Hallway / Door | High-contrast read-only Door Sign (`Free` / `In use` / `Blocked` + next 3 slots, zero PII) |
| `/login` | All Roles | Validated demo credential sign-in (**Student**, **Faculty**, **Security Guard**) |
| `/rooms` | Student / Faculty | 7-day register, seat/projector/time filters, timeline ribbons, live cost estimate, and booking form |
| `/bookings` | Student | 4-step pass, brass 6-digit key code, `.ics` calendar export (`-PT30M` alarm), nudge & strike appeal |
| `/requests` | Faculty | Scoped approval queue (sees only requests naming that faculty) with Approve / Reject |
| `/approve/[token]` | Faculty (No Login) | Signed, expiring one-time approval page |
| `/desk` | Security Guard | **English / हिन्दी / తెలుగు** keypad terminal for handover & return condition inspection |
| `/notices` | All Signed-In | Role-scoped transactional notices inbox |
| `/admin` | Room Office | Key reissue, strike clearing, atomic room move, release override (`displaced`), maintenance blocks & audit log |
| `/lab` | Judges | Interactive Edge-Case Lab for live concurrency demos |

---

## 6. Local Setup

```bash
git clone https://github.com/Capabl-Nxyen/Dvara.git
cd Dvara
cp .env.example .env.local   # Configure DATABASE_URL, SESSION_SECRET, DEMO_MODE=true
npm install
npm run db:setup             # Applies schema.sql + seed.sql (PostgreSQL with btree_gist)
npm run dev                  # Open http://localhost:3000
```

### Environment Variables

| Variable | Required | Purpose |
| :--- | :--- | :--- |
| `DATABASE_URL` | **Yes** | Pooled PostgreSQL connection string (Neon/Supabase/local) |
| `SESSION_SECRET` | **Yes** | Random 32+ char secret for HMAC-signed cookies & approval tokens |
| `DEMO_MODE` | **Yes** | `"true"` enables demo logins, admin reset, and 60-min idle refresh |
| `NEXT_PUBLIC_DEMO_MODE` | **Yes** | `"true"` shows demo controls in the UI |
| `NEXT_PUBLIC_APP_URL` | **Yes** | Public HTTPS origin (e.g. `https://your-app.vercel.app`) for WhatsApp & approval links |
| `NOTIFY_WEBHOOK_URL` | Optional | Slack/Discord webhook URL for transactional notices |
| `DEMO_RESET_THROTTLE_MS` | Optional | Overrides the 60s idle-reset throttle (used by `test-reset-race.mjs`) |

---

## 7. Verification Suites

```bash
npm run typecheck                                              # TypeScript check
npm test                                                       # 18 pure unit tests (tsx --test)

# Live suites (run against a running server + test DB branch)
BASE_URL=http://localhost:3005 node scripts/test-concurrency.mjs
BASE_URL=http://localhost:3005 node scripts/walk-workflow.mjs
BASE_URL=http://localhost:3005 node scripts/test-approval-link.mjs
BASE_URL=http://localhost:3005 node scripts/test-overrides-notices.mjs
BASE_URL=http://localhost:3005 node scripts/test-reset-race.mjs
```

---

## 8. Tech Stack, Credits & AI Tools Disclosure

- **Framework & Language:** Next.js `15.5.31` (App Router), React `19.1.0`, TypeScript `5.9.2`
- **Styling & Font:** Tailwind CSS `v4`, `Atkinson Hyperlegible` (`next/font/google`, Braille Institute)
- **3D Campus Map:** `three` (`Three.js` + `OrbitControls`)
- **Database & Validation:** PostgreSQL (`pg` + `btree_gist`), `zod` `4.1.11`
- **Tooling:** `lucide-react`, `tsx`
- **Documentation:** See [docs/DECISIONS.md](docs/DECISIONS.md), [docs/CODE_TOUR.md](docs/CODE_TOUR.md), and [docs/REVIEW.md](docs/REVIEW.md).
- **AI Coding Tools Disclosure:** In accordance with Lambda Hackathon rules, **Antigravity (Gemini)** was used for code generation, UI/UX refactoring, and running automated verification suites, and **Claude** was used for architecture planning and review prompts. All changes were checked via `npm run typecheck`, `npm test`, and the 5 live HTTP/concurrency scripts listed above.
