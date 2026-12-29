-- SlotLock PostgreSQL Schema (PostgreSQL 15+ / Neon / Supabase)
-- Kernel-level concurrency safety via btree_gist + EXCLUDE USING gist + half-open tstzrange.

CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Campus users (sample accounts only in seed.sql; no real student personal data)
CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT NOT NULL UNIQUE,
  full_name   TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('student', 'club_rep', 'admin')),
  department  TEXT NOT NULL DEFAULT 'General',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (email LIKE '%@example.org')
);

-- Idempotent migration for databases created before the @example.org switch
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_check;
UPDATE users SET email = replace(email, '@iith.ac.in', '@example.org') WHERE email LIKE '%@iith.ac.in';
ALTER TABLE users ADD CONSTRAINT users_email_check CHECK (email LIKE '%@example.org');

-- 2. Bookable campus resources (sports courts, club/seminar rooms, shared lab gear)
CREATE TABLE IF NOT EXISTS resources (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL UNIQUE,
  category        TEXT NOT NULL CHECK (category IN ('sports', 'room', 'lab_equipment')),
  location_label  TEXT NOT NULL,
  description     TEXT NOT NULL DEFAULT '',
  capacity_label  TEXT NOT NULL DEFAULT '1 group',
  buffer_minutes  INT  NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0 AND buffer_minutes <= 120),
  max_duration_m  INT  NOT NULL DEFAULT 120 CHECK (max_duration_m >= 30),
  is_operational  BOOLEAN NOT NULL DEFAULT true,
  status_note     TEXT,
  is_add_on       BOOLEAN NOT NULL DEFAULT false,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Parent booking record (single-resource or multi-resource bundle locked atomically)
CREATE TABLE IF NOT EXISTS bookings (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL REFERENCES users(id),
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ NOT NULL,
  status           TEXT NOT NULL DEFAULT 'confirmed'
                     CHECK (status IN ('held', 'confirmed', 'checked_in', 'cancelled', 'expired', 'no_show', 'maintenance')),
  hold_expires_at  TIMESTAMPTZ,
  purpose          TEXT NOT NULL,
  team_tag         TEXT,
  idempotency_key  TEXT UNIQUE,
  cancelled_reason TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  CHECK (status <> 'held' OR hold_expires_at IS NOT NULL)
);

-- 4. Per-resource allocations enforcing overlap freedom inside the PostgreSQL kernel.
-- buffer_minutes is snapshotted at insert time so updating resources.buffer_minutes later
-- never violates generated-column immutability.
-- All arithmetic is anchored AT TIME ZONE 'UTC' so expressions are strictly IMMUTABLE.
CREATE TABLE IF NOT EXISTS booking_allocations (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id       UUID NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  resource_id      UUID NOT NULL REFERENCES resources(id),
  starts_at        TIMESTAMPTZ NOT NULL,
  ends_at          TIMESTAMPTZ NOT NULL,
  buffer_minutes   INT  NOT NULL DEFAULT 0 CHECK (buffer_minutes >= 0 AND buffer_minutes <= 120),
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
  status           TEXT NOT NULL DEFAULT 'confirmed'
                     CHECK (status IN ('held', 'confirmed', 'checked_in', 'cancelled', 'expired', 'no_show', 'maintenance')),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at),
  UNIQUE (booking_id, resource_id),
  CONSTRAINT alloc_no_overlap
    EXCLUDE USING gist (
      resource_id WITH =,
      period WITH &&
    ) WHERE (status IN ('held', 'confirmed', 'checked_in', 'maintenance'))
);

-- Fast calendar lookup index matching the partial exclusion predicate
CREATE INDEX IF NOT EXISTS idx_alloc_resource_period
  ON booking_allocations USING gist (resource_id, period)
  WHERE status IN ('held', 'confirmed', 'checked_in', 'maintenance');

CREATE INDEX IF NOT EXISTS idx_alloc_booking_id
  ON booking_allocations (booking_id);

-- Fast sweeper index for expiring tentative holds
CREATE INDEX IF NOT EXISTS idx_bookings_held_expiry
  ON bookings (hold_expires_at)
  WHERE status = 'held';

CREATE INDEX IF NOT EXISTS idx_bookings_user_created
  ON bookings (user_id, created_at DESC);

-- 5. Immutable audit log for admin overrides, race rejections (23P01), sweeps & transitions
CREATE TABLE IF NOT EXISTS audit_logs (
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

CREATE INDEX IF NOT EXISTS idx_audit_created_at
  ON audit_logs (created_at DESC);
