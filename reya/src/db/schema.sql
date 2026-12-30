-- Dvara Rooms Schema (PostgreSQL 15+ / Neon / Supabase)
-- Lecture-hall classroom booking with faculty approval, key custody, strikes,
-- and kernel-level concurrency protection via btree_gist + EXCLUDE USING gist.

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Fresh room-register schema resets prior demo tables safely ONLY when explicitly run via db:setup on branch rooms.
DROP TABLE IF EXISTS notices CASCADE;
DROP TABLE IF EXISTS demo_meta CASCADE;
DROP TABLE IF EXISTS audit_logs CASCADE;
DROP TABLE IF EXISTS strikes CASCADE;
DROP TABLE IF EXISTS booking_allocations CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS resources CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- 1. Campus users (synthetic @example.org accounts only; zero real student data)
CREATE TABLE users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT NOT NULL UNIQUE,
  full_name   TEXT NOT NULL,
  roll_no     TEXT,
  role        TEXT NOT NULL CHECK (role IN ('student', 'faculty', 'security', 'admin')),
  department  TEXT NOT NULL DEFAULT 'General',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (email LIKE '%@example.org')
);

-- 2. Lecture-hall rooms (7 rooms only: LH-1..LH-6 + Seminar Hall)
CREATE TABLE resources (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL UNIQUE,
  location_label  TEXT NOT NULL,
  capacity        INT  NOT NULL CHECK (capacity > 0),
  has_projector   BOOLEAN NOT NULL DEFAULT true,
  buffer_minutes  INT  NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0 AND buffer_minutes <= 60),
  is_operational  BOOLEAN NOT NULL DEFAULT true,
  status_note     TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Room bookings (request -> faculty approval -> key custody -> return)
CREATE TABLE bookings (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL REFERENCES users(id),
  faculty_id          UUID REFERENCES users(id),
  roll_no             TEXT,
  department          TEXT NOT NULL DEFAULT 'General',
  starts_at           TIMESTAMPTZ NOT NULL,
  ends_at             TIMESTAMPTZ NOT NULL,
  av_needed           BOOLEAN NOT NULL DEFAULT false,
  cost_estimate_inr   INT NOT NULL DEFAULT 0 CHECK (cost_estimate_inr >= 0),
  cost_breakdown      JSONB NOT NULL DEFAULT '{}'::jsonb,
  status              TEXT NOT NULL DEFAULT 'held'
                        CHECK (status IN (
                          'held',
                          'confirmed',
                          'rejected',
                          'expired',
                          'cancelled',
                          'key_out',
                          'no_show',
                          'displaced',
                          'returned',
                          'maintenance'
                        )),
  hold_expires_at     TIMESTAMPTZ,
  purpose             TEXT NOT NULL,
  decision_reason     TEXT,
  decided_at          TIMESTAMPTZ,
  decided_by          UUID REFERENCES users(id),
  nudge_count         INT NOT NULL DEFAULT 0,
  last_nudged_at      TIMESTAMPTZ,

  -- Key custody state
  key_code            TEXT CHECK (key_code IS NULL OR key_code ~ '^[0-9]{6}$'),
  key_valid_from      TIMESTAMPTZ,
  key_valid_until     TIMESTAMPTZ,
  key_failed_attempts INT NOT NULL DEFAULT 0 CHECK (key_failed_attempts >= 0),
  key_locked          BOOLEAN NOT NULL DEFAULT false,
  key_issued_at       TIMESTAMPTZ,
  key_issued_by       UUID REFERENCES users(id),
  key_returned_at     TIMESTAMPTZ,
  key_returned_by     UUID REFERENCES users(id),
  room_condition      TEXT CHECK (room_condition IS NULL OR room_condition IN ('fine', 'not_cleaned', 'damaged')),
  condition_note      TEXT,

  idempotency_key     TEXT UNIQUE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (status <> 'held' OR hold_expires_at IS NOT NULL)
);

-- 4. Per-room allocation enforcing overlap freedom inside the PostgreSQL kernel.
-- Only held, confirmed, key_out, and maintenance block a slot.
CREATE TABLE booking_allocations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  resource_id      UUID NOT NULL REFERENCES resources(id),
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ NOT NULL,
  buffer_minutes   INT  NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0 AND buffer_minutes <= 60),
  effective_until  TIMESTAMPTZ GENERATED ALWAYS AS (
                     ((ends_at AT TIME ZONE 'UTC') + make_interval(mins => buffer_minutes)) AT TIME ZONE 'UTC'
                   ) STORED,
  period           TSTZRANGE GENERATED ALWAYS AS (
                     tstzrange(
                       starts_at,
                       ((ends_at AT TIME ZONE 'UTC') + make_interval(mins => buffer_minutes)) AT TIME ZONE 'UTC',
                       '[)'
                     )
                   ) STORED,
  status           TEXT NOT NULL DEFAULT 'held'
                     CHECK (status IN (
                       'held',
                       'confirmed',
                       'rejected',
                       'expired',
                       'cancelled',
                       'key_out',
                       'no_show',
                       'displaced',
                       'returned',
                       'maintenance'
                     )),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  UNIQUE (booking_id, resource_id),
  CONSTRAINT alloc_no_overlap
    EXCLUDE USING gist (
      resource_id WITH =,
      period WITH &&
    ) WHERE (status IN ('held', 'confirmed', 'key_out', 'maintenance'))
);

CREATE INDEX idx_alloc_resource_period
  ON booking_allocations USING gist (resource_id, period)
  WHERE status IN ('held', 'confirmed', 'key_out', 'maintenance');

CREATE INDEX idx_alloc_booking_id
  ON booking_allocations (booking_id);

CREATE INDEX idx_bookings_held_expiry
  ON bookings (hold_expires_at)
  WHERE status = 'held';

CREATE INDEX idx_bookings_no_show_expiry
  ON bookings (key_valid_until)
  WHERE status = 'confirmed';

CREATE INDEX idx_bookings_faculty_status
  ON bookings (faculty_id, status, created_at DESC);

CREATE INDEX idx_bookings_user_status
  ON bookings (user_id, status, created_at DESC);

-- 5. Strikes ledger (3 active strikes in 30 days -> 7-day booking suspension)
CREATE TABLE strikes (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       UUID NOT NULL REFERENCES users(id),
  booking_id    UUID REFERENCES bookings(id) ON DELETE SET NULL,
  reason        TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  cleared_at    TIMESTAMPTZ,
  cleared_by    UUID REFERENCES users(id),
  clear_reason  TEXT
);

CREATE INDEX idx_strikes_user_created
  ON strikes (user_id, created_at DESC)
  WHERE cleared_at IS NULL;

-- 6. Immutable audit log for approvals, rejections, key moves, strikes, overrides & 23P01 conflicts
CREATE TABLE audit_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES users(id),
  actor_name  TEXT NOT NULL,
  actor_role  TEXT NOT NULL,
  action      TEXT NOT NULL,
  resource_id UUID REFERENCES resources(id),
  booking_id  UUID REFERENCES bookings(id) ON DELETE SET NULL,
  sqlstate    TEXT,
  detail      TEXT NOT NULL,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_audit_created_at
  ON audit_logs (created_at DESC);

-- 7. Transactional notices outbox (written inside the same tx as the state change; optional webhook delivery)
CREATE TABLE notices (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  booking_id   UUID REFERENCES bookings(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL CHECK (kind IN (
                 'request_made',
                 'approved',
                 'rejected',
                 'expired',
                 'released',
                 'moved',
                 'strike_added',
                 'key_overdue'
               )),
  text         TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at      TIMESTAMPTZ,
  sent_at      TIMESTAMPTZ,
  attempts     INT NOT NULL DEFAULT 0 CHECK (attempts >= 0)
);

CREATE INDEX idx_notices_recipient_unread
  ON notices (recipient_id, read_at, created_at DESC);

CREATE INDEX idx_notices_unsent
  ON notices (created_at ASC)
  WHERE sent_at IS NULL AND attempts < 3;

-- 8. Tiny key-value table tracking automatic demo reset (daily IST + 60-min idle)
CREATE TABLE demo_meta (
  key            TEXT PRIMARY KEY,
  value          TEXT NOT NULL,
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
