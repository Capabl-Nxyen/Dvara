# SlotLock — Lambda Hackathon Round 1 Project Report

**Event:** Lambda Hackathon (Elan & nVision, IIT Hyderabad)  
**Theme:** *Beyond the Group Chat: replacing the campus workflows that run on WhatsApp groups and Google Forms*  
**Focus Area:** Focus Area 5 — Booking Shared Resources (sports courts, rooms, and lab equipment)  
**Date:** December 29, 2026

> **Before submitting on Google Drive:** Fill in your deployed live URL, GitHub repo link, team member names, and demo video link below, then export this file to PDF (or upload as a Google Doc) with access set to *"Anyone with the link"*.

- **Live Deployed App:** `[INSERT VERCEL URL]`
- **Public GitHub Repo:** `[INSERT GITHUB REPO URL]`
- **Demo Video (2–5 min):** `[INSERT DRIVE/LOOM/YOUTUBE LINK]`
- **Team Members:** `[INSERT NAMES]`

---

## 1. The Chosen Workflow & Target Users

We chose **Focus Area 5: Shared Resource Booking** across three overlapping campus personas:

1. **Students** booking peak evening slots for sports facilities (e.g., SNCC squash courts, floodlit tennis court) and shared lab equipment (e.g., Tinkerers' Lab 3D printer bay).
2. **Club Coordinators / Student Reps** reserving seminar/club rooms and bundling shared add-on equipment (e.g., *Seminar Room A-204 + 4K Projector*, *Squash Court 1 + Digital Scoreboard*).
3. **Facility Admins / Staff** managing turnover buffers, expiring holds, no-show releases, and maintenance outages (modeled after real renovation notices like Badminton Court 1).

## 2. Why WhatsApp Groups, Emails & Google Forms Fail

| Failure Mode | What Happens Today | How SlotLock Fixes It |
|---|---|---|
| **No shared state / race conditions** | Two groups DM/email for the same court simultaneously; conflict happens physically at the court. | PostgreSQL `EXCLUDE USING gist` + `tstzrange` blocks overlapping writes at the kernel level (`23P01 → 409 Conflict`). |
| **Unstructured durations & hidden buffers** | Informal windows (*"6 PM for an hour or two"*) omit cleanup/cooldown gaps. | UTC-anchored generated column `effective_until = ends_at + buffer_minutes` enforces reset time invisibly on the DB while displaying clean user times. |
| **Ghost holds & silent cancellations** | Someone cancels on WhatsApp, but the spreadsheet/email still blocks the slot. | Explicit partial predicate `WHERE (status IN ('held', 'confirmed', 'checked_in', 'maintenance'))` releases inventory immediately on `cancelled`, `expired`, or `no_show`. |
| **Partial bundle failures** | Booking a hall succeeds while the projector request gets rejected later. | Normalized `bookings` + `booking_allocations` rows inserted in a single SQL transaction; any conflict rolls back the entire bundle. |
| **Cold-start adoption gap** | New apps fail if only 20% of campus signs up. | Supply-anchored ledger works as soon as one facility admin adopts it; zero-API `wa.me` share links push daily schedules and booking cards back into existing WhatsApp groups. |

## 3. Solution Architecture

- **Frontend:** Next.js 15 (App Router, TypeScript), Tailwind CSS v4, responsive IST day-grid calendar, 1-click demo role switcher (`Student`, `Club Rep`, `Admin`), and built-in **Edge-Case Lab**.
- **Backend:** Next.js Route Handlers with Zod input validation, HMAC-signed HttpOnly demo session cookies, transactional `pg` client wrapper, and normalized `audit_logs`.
- **Database:** PostgreSQL 15+ using `btree_gist` extension to combine scalar equality (`resource_id WITH =`) and continuous interval overlap (`period WITH &&`) in one GiST exclusion index.
- **Timezone discipline:** All timestamps stored as UTC `TIMESTAMPTZ` and rendered in `Asia/Kolkata (+05:30)` strictly at the UI boundary.

### Core Schema Highlights
- `users` — synthetic sample `@example.org` personas (zero real student personal data).
- `resources` — sports courts, rooms, lab bays, plus pairable add-on equipment (`is_add_on`), `buffer_minutes`, and `is_operational` flags.
- `bookings` — parent booking row (`status`, `hold_expires_at`, `purpose`, `idempotency_key`, `cancelled_reason`).
- `booking_allocations` — per-resource allocation rows carrying the `buffer_minutes` snapshot, immutable UTC `effective_until` and `period` generated columns, and the partial `EXCLUDE USING gist` constraint `alloc_no_overlap`.
- `audit_logs` — immutable trail of every creation, `23P01` conflict attempt, hold sweep, status transition, and admin maintenance override.

## 4. Messy Edge Cases Engineered & Verified

1. **Simultaneous Double-Click Race (`Promise.all`):** Tested in-app (Edge-Case Lab #1) and via `scripts/test-concurrency.mjs` (N parallel workers) — 1 winner (`201 Created`), N-1 rejections (`409 Conflict`, `SQLSTATE 23P01`) with clickable nearest free slots.
2. **Adjacent Back-to-Back Packing:** Half-open `[start, end)` `tstzrange` allows `[18:00, 19:00)` and `[19:00, 20:00)` on the same court while rejecting `[18:30, 19:30)`.
3. **Turnover / Setup Buffer:** `Seminar Room A-204` (+15m reset) rejects `15:00–15:30` after a `14:00–15:00` booking and accepts `15:15–16:00`.
4. **Expiring Tentative Holds (`now()` immutability trap):** Since PostgreSQL forbids `now()` inside an exclusion predicate, SlotLock sweeps expired holds via both an explicit endpoint (`POST /api/admin/sweep-holds`) and opportunistic clearing inside `POST /api/bookings`.
5. **No-Show / Cancel Auto-Release:** Conditional transitions (`UPDATE ... WHERE status = ANY(...)`) prevent double-transitions and immediately free inventory.
6. **Atomic Multi-Resource Bundle Rollback & Idempotent Retries:** Reserving `[Court + Scoreboard]` rolls back both if either conflicts. Duplicate `idempotency_key` retries return `200 OK` (`idempotentReplay: true`) instead of false errors.
7. **Admin Maintenance Override:** Overlapping maintenance blocks return `409` with the exact list of affected bookings unless the admin explicitly checks *Displace conflicting bookings*, which cancels and audit-logs them inside one transaction.

## 5. Honest Limits, Trade-Offs & 10× Scale Plan

- **Physical compliance:** PostgreSQL prevents double-booked database rows, not physical court squatting. Real deployment pairs SlotLock with staff check-in and a short grace period for no-show release.
- **High-contention write hotspots (10× scale):** Plain `INSERT`s raising `23P01` cause lock-wait overhead under flash crowds. First scaling upgrades: `INSERT ... ON CONFLICT DO NOTHING` (separate idempotency lookup), per-user rate limiting, and staggered slot-release windows.
- **Hold sweeper lag:** Serverless free-tier crons can sleep; move expiry sweeps to `pg_cron` running every 15–60 seconds alongside opportunistic pre-insert sweeping.
- **Split-brain governance:** Admins must never hold slots solely over WhatsApp DMs; SlotLock must remain the single canonical ledger.

## 6. Open-Source Credits & AI Disclosure

- **Open-source stack:** Next.js, React, Tailwind CSS, `pg`, Zod, Lucide React, PostgreSQL (`btree_gist`).
- **AI disclosure:** Built with assistance from Google Antigravity (Gemini) for scaffolding, API/UI implementation, and documentation drafting, with all concurrency invariants enforced deterministically in PostgreSQL and verifiable via `npm run test:race` and the Edge-Case Lab.
