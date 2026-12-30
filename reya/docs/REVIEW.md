# Team Code Review Checklist

Fill in **Reviewed by** and **Date** as each team member reads and understands the file before Round 2 Q&A. See [CODE_TOUR.md](CODE_TOUR.md) for the reading guide and judge questions.

| # | File | Focus area | Reviewed by | Date |
| - | ---- | ---------- | ----------- | ---- |
| 1 | `src/db/schema.sql` | Tables, `EXCLUDE USING gist` constraint, `notices` outbox | | |
| 2 | `src/lib/state-machine.ts` | 10 allowed `(from, to, who)` transitions and blocking statuses | | |
| 3 | `src/lib/db.ts` | Pool config, `withTransaction`, `23P01` error helpers | | |
| 4 | `src/lib/key-custody.ts` | 6-digit code, pickup window, short-notice hold expiry | | |
| 5 | `src/lib/guardrails.ts` | Quota constant, 3-strike rolling window, suspension math | | |
| 6 | `src/lib/cost.ts` | Pure IST weekday after-5 pm and weekend cost estimator | | |
| 7 | `src/lib/booking-service.ts` | Booking tx & locks, quota lock, lazy expiry, demo reset, admin move, key custody | | |
| 8 | `src/lib/notice-templates.ts` & `src/lib/notices.ts` | Transactional notices outbox, key-code redaction, `after()` webhook | | |
| 9 | `src/app/api/admin/bookings/[id]/move/route.ts` | Thin Zod-validated route handler and `SlotLockError` mapping | | |
| 10 | `src/components/DoorSignView.tsx` | Privacy-safe public door sign, 30 s visible poll, 30 min cap | | |
