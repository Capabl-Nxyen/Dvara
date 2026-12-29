# SlotLock — Lecture-Hall Room Register (Round 1 Report)

**Event:** Lambda Hackathon (Elan & nVision, IIT Hyderabad)  
**Theme:** *Beyond the Group Chat: replacing the campus workflows that run on WhatsApp groups and Google Forms*  
**Workflow:** Lecture-hall classroom booking (`LH-1`–`LH-6`, `Seminar Hall`), from request through faculty approval, Security Desk key handover, and room-condition return.

---

## 1. For Judges — Quick Walkthrough

Open the deployed app and follow the slim **guide strip** under the demo bar:
`1 Request a room` → `2 Approve it` (switches to the **exact faculty named in your request**) → `3 Give the key` (uses your booking if its pickup window is open, otherwise sample `LH-5` and says which) → `4 Take it back`.

Sample data is relative to `now()` and resets automatically on the first request of a new IST day or after **60 idle minutes** (guarded by a PostgreSQL advisory lock, throttling `last_active_at` writes to at most once per minute).

## 2. Why the Current Workflow Fails

1. **Fragmented paper/email approvals:** Requests require mandatory faculty recommendation over email threads with zero shared visibility of who already asked for the room.
2. **No key accountability:** Keys are logged in physical registers at Security Desk; overdue returns aren't flagged to the next student booking the room, and no-shows waste peak evening slots.
3. **Hidden costs & opaque penalties:** Students don't see estimated after-5 pm/weekend attender and AV charges until later, and dirty-room strikes aren't tracked transparently.
4. **Race conditions:** Two clubs emailing or DMing concurrently both believe they have the hall.

## 3. Solution & Architecture

- **PostgreSQL kernel enforcement:** `btree_gist` + `EXCLUDE USING gist (resource_id WITH =, period WITH &&)` blocking only `held`, `confirmed`, `key_out`, and `maintenance`.
- **Serialized guardrails:** `SELECT ... FOR UPDATE` on `users` inside the insert transaction enforces max 2 open requests; sorted `pg_advisory_xact_lock` + 1 retry on `40P01` prevents deadlocks.
- **Single state machine:** One table (`src/lib/state-machine.ts`) defines all 9 allowed `(from, to, who)` transitions; every move writes to `audit_logs`.
- **Key custody:** Approval issues a 6-digit code valid `[start - 15m, start + 20m]`; 5 wrong attempts lock the code until Admin reissue; overdue keys (`end + 15m`) warn the next booking.
- **Public door sign (`/room/[slug]`):** No-login read-only hallway status screen (`Free until ...`, `In use until ...`, `Blocked until ...`) listing today's next 3 bookings (time and purpose only — zero personal data). Polls every 30 s while visible and stops after 30 min with `Tap to refresh`.
- **Lazy evaluation & short-notice expiry:** Approval expiry uses `min(start, max(requested + 30 min, min(requested + 24 h, start - 2 h)))`; unanswered holds expire lazily and missed key pickups transition to `no_show` + 1 strike without needing external cron workers.
- **Mobile-first & laptop register UI:** Atkinson Hyperlegible Next, pattern + word statuses, 44 px tap targets, laptop split layouts (`1120 px`), keyboard-accessible keypad & dialogs, `.ics` export with 30-min reminders, and `wa.me`/`mailto:` faculty nudge links.

## 4. Trade-Offs & Scaling

See [DECISIONS.md](DECISIONS.md) for 8 architecture decisions, their trade-offs, and what breaks first at 10× load.

## 5. Credits & AI Tools Used

- Libraries & font: Next.js, React, Tailwind CSS, `pg`, Zod, Lucide React, PostgreSQL (`btree_gist`), Atkinson Hyperlegible Next (SIL OFL).
- AI tools used: **Google Antigravity (Gemini Helium)** for code/schema/API/UI/tests/docs; **Claude** for planning and review prompts. All database invariants and API routes are verified against Neon PostgreSQL 18.
