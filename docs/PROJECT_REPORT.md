# SlotLock — Lecture-Hall Room Register (Round 1 Report)

**Event:** Lambda Hackathon (Elan & nVision, IIT Hyderabad)  
**Theme:** *Beyond the Group Chat: replacing the campus workflows that run on WhatsApp groups and Google Forms*  
**Workflow:** Lecture-hall classroom booking (`LH-1`–`LH-6`, `Seminar Hall`), from request through faculty approval, Security Desk key handover, and room-condition return.

---

## 1. Why the Current Workflow Fails

1. **Fragmented paper/email approvals:** Requests require mandatory faculty recommendation over email threads with zero shared visibility of who already asked for the room.
2. **No key accountability:** Keys are logged in physical registers at Security Desk; overdue returns aren't flagged to the next student booking the room, and no-shows waste peak evening slots.
3. **Hidden costs & opaque penalties:** Students don't see estimated after-5 pm/weekend attender and AV charges until later, and dirty-room strikes aren't tracked transparently.
4. **Race conditions:** Two clubs emailing or DMing concurrently both believe they have the hall.

## 2. Solution & Architecture

- **PostgreSQL kernel enforcement:** `btree_gist` + `EXCLUDE USING gist (resource_id WITH =, period WITH &&)` blocking only `held`, `confirmed`, `key_out`, and `maintenance`.
- **Serialized guardrails:** `SELECT ... FOR UPDATE` on `users` inside the insert transaction enforces max 2 open requests; sorted `pg_advisory_xact_lock` + 1 retry on `40P01` prevents deadlocks.
- **Single state machine:** One table (`src/lib/state-machine.ts`) defines all 9 allowed `(from, to, who)` transitions; every move writes to `audit_logs`.
- **Key custody:** Approval issues a 6-digit code valid `[start - 15m, start + 20m]`; 5 wrong attempts lock the code until Admin reissue; overdue keys (`end + 15m`) warn the next booking.
- **Lazy evaluation:** Unanswered holds (`min(24h, start - 2h)`) expire lazily and missed key pickups transition to `no_show` + 1 strike without needing external cron infrastructure.
- **Mobile-first register UI:** Built for 375 px corridors using Atkinson Hyperlegible Next, pattern + word statuses, 44 px tap targets, `.ics` export with 30-min reminders, and `wa.me`/`mailto:` faculty nudge links.

## 3. Trade-Offs & Scaling

See [DECISIONS.md](DECISIONS.md) for 6 architecture decisions, their trade-offs, and what breaks first at 10× load.

## 4. Credits & AI Disclosure

- Open-source: Next.js, React, Tailwind CSS, `pg`, Zod, Lucide React, PostgreSQL (`btree_gist`), Atkinson Hyperlegible Next.
- AI coding assistance: Google Antigravity (Gemini) assisted with code, tests, and documentation drafts. All database invariants and API routes are verified against Neon PostgreSQL 18.
