-- SlotLock Sample Seed Data (100% synthetic sample personas, zero real student data)
-- Safe to re-run: uses ON CONFLICT DO NOTHING and fixed deterministic UUIDs.

-- Demo users (synthetic @example.org accounts)
INSERT INTO users (id, email, full_name, role, department) VALUES
  ('11111111-1111-4111-8111-111111111101', 'student@example.org',  'Aarav Kulkarni',        'student',  'Computer Science'),
  ('11111111-1111-4111-8111-111111111102', 'clubrep@example.org',  'Diya Nair (Club Rep)',  'club_rep', 'Sports & Cultural Council'),
  ('11111111-1111-4111-8111-111111111103', 'admin@example.org',    'Sports Complex Admin',  'admin',    'SNCC Operations')
ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  full_name = EXCLUDED.full_name,
  role = EXCLUDED.role,
  department = EXCLUDED.department;

-- Campus resources grounded in IIT Hyderabad (Kandi) facilities
INSERT INTO resources (id, slug, name, category, location_label, description, capacity_label, buffer_minutes, max_duration_m, is_operational, status_note, is_add_on) VALUES
  ('22222222-2222-4222-8222-222222222201', 'squash-1',       'Squash Court 1',               'sports',        'SNCC Sports Complex, Wing A', 'Maple-floor championship court with peak evening demand.',         '4 players',  0,  120, true,  NULL,                                           false),
  ('22222222-2222-4222-8222-222222222202', 'squash-2',       'Squash Court 2',               'sports',        'SNCC Sports Complex, Wing A', 'Standard glass-back squash court for singles/doubles.',             '4 players',  0,  120, true,  NULL,                                           false),
  ('22222222-2222-4222-8222-222222222203', 'tennis-1',       'Tennis Court 1 (Floodlit)',    'sports',        'SNCC Outdoor Arena',          'Synthetic hard court with floodlights active until 21:30 IST.',     '4 players',  10, 120, true,  NULL,                                           false),
  ('22222222-2222-4222-8222-222222222204', 'badminton-1',    'Badminton Court 1',            'sports',        'SNCC Indoor Hall',            'Indoor synthetic court — currently closed for flooring overhaul.',  '4 players',  0,  120, false, 'Under renovation (mirrors DoST sports notice)', false),
  ('22222222-2222-4222-8222-222222222205', 'seminar-a',      'Seminar Room A-204',           'room',          'Academic Block A, Floor 2',   'AV-equipped club meeting & hackathon prep room (15m reset buffer).','40 seats',   15, 180, true,  NULL,                                           false),
  ('22222222-2222-4222-8222-222222222206', 'club-studio',    'Music & Jam Room',             'room',          'Student Activity Center',     'Soundproof rehearsal space (15m equipment handover buffer).',       '10 members', 15, 180, true,  NULL,                                           false),
  ('22222222-2222-4222-8222-222222222207', 'lab-3d-printer', 'Prusa MK4 3D Printer Bay',     'lab_equipment', 'Tinkerers'' Lab, Block C',    'High-precision FDM bay (15m bed-cooldown turnover buffer).',        '1 team',     15, 240, true,  NULL,                                           false),
  ('22222222-2222-4222-8222-222222222208', 'scoreboard',     'Portable Digital Scoreboard',  'lab_equipment', 'SNCC Equipment Room',         'Add-on asset for tournaments (book atomically with a court).',      '1 unit',     0,  240, true,  'Pairable add-on resource',                     true),
  ('22222222-2222-4222-8222-222222222209', 'projector-1',    '4K Portable Laser Projector',  'lab_equipment', 'SAC AV Desk',                 'Add-on AV kit (book atomically with a room or ground).',            '1 unit',     10, 240, true,  'Pairable add-on resource',                     true)
ON CONFLICT (slug) DO NOTHING;

-- Seed realistic sample bookings anchored to TODAY in IST (Asia/Kolkata)
DO $$
DECLARE
  today_ist DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  -- 1. Back-to-back confirmed booking on Squash Court 1: 18:00-19:00 IST
  INSERT INTO bookings (id, user_id, starts_at, ends_at, status, purpose, team_tag, idempotency_key)
  VALUES (
    '33333333-3333-4333-8333-333333333301',
    '11111111-1111-4111-8111-111111111101',
    ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
    'confirmed',
    'Inter-Hostel Doubles Warmup',
    'Kapila Block',
    'seed-squash1-1800'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444401',
    '33333333-3333-4333-8333-333333333301',
    '22222222-2222-4222-8222-222222222201',
    ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
    0,
    'confirmed'
  ) ON CONFLICT (id) DO NOTHING;

  -- 2. Adjacent [19:00, 20:00) proving half-open tstzrange packing succeeds
  INSERT INTO bookings (id, user_id, starts_at, ends_at, status, purpose, team_tag, idempotency_key)
  VALUES (
    '33333333-3333-4333-8333-333333333302',
    '11111111-1111-4111-8111-111111111102',
    ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '20:00') AT TIME ZONE 'Asia/Kolkata'),
    'checked_in',
    'Squash Club Ladder Match',
    'IITH Squash Club',
    'seed-squash1-1900'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444402',
    '33333333-3333-4333-8333-333333333302',
    '22222222-2222-4222-8222-222222222201',
    ((today_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '20:00') AT TIME ZONE 'Asia/Kolkata'),
    0,
    'checked_in'
  ) ON CONFLICT (id) DO NOTHING;

  -- 3. Already-expired tentative hold on Squash Court 2: 17:00-18:00 IST
  -- Demonstrates the now() immutability trap: still blocks until sweeper runs!
  INSERT INTO bookings (id, user_id, starts_at, ends_at, status, hold_expires_at, purpose, team_tag, idempotency_key)
  VALUES (
    '33333333-3333-4333-8333-333333333303',
    '11111111-1111-4111-8111-111111111101',
    ((today_ist + time '17:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    'held',
    now() - interval '6 minutes',
    'Tentative Practice (Hold Expired — Ready to Sweep)',
    'Demo Hold',
    'seed-expired-hold'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444403',
    '33333333-3333-4333-8333-333333333303',
    '22222222-2222-4222-8222-222222222202',
    ((today_ist + time '17:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    0,
    'held'
  ) ON CONFLICT (id) DO NOTHING;

  -- 4. Turnover buffer demo on Seminar Room A-204: 14:00-15:00 IST (+15m buffer -> 15:15 blocked)
  INSERT INTO bookings (id, user_id, starts_at, ends_at, status, purpose, team_tag, idempotency_key)
  VALUES (
    '33333333-3333-4333-8333-333333333304',
    '11111111-1111-4111-8111-111111111102',
    ((today_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '15:00') AT TIME ZONE 'Asia/Kolkata'),
    'confirmed',
    'Elan & nVision Tech Briefing (+ Projector)',
    'Lambda Club',
    'seed-seminar-buffer'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES
    (
      '44444444-4444-4444-8444-444444444404',
      '33333333-3333-4333-8333-333333333304',
      '22222222-2222-4222-8222-222222222205',
      ((today_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata'),
      ((today_ist + time '15:00') AT TIME ZONE 'Asia/Kolkata'),
      15,
      'confirmed'
    ),
    (
      '44444444-4444-4444-8444-444444444405',
      '33333333-3333-4333-8333-333333333304',
      '22222222-2222-4222-8222-222222222209',
      ((today_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata'),
      ((today_ist + time '15:00') AT TIME ZONE 'Asia/Kolkata'),
      10,
      'confirmed'
    )
  ON CONFLICT (id) DO NOTHING;

  -- 5. Maintenance block on Badminton Court 1 (all day today)
  INSERT INTO bookings (id, user_id, starts_at, ends_at, status, purpose, team_tag, idempotency_key)
  VALUES (
    '33333333-3333-4333-8333-333333333305',
    '11111111-1111-4111-8111-111111111103',
    ((today_ist + time '06:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '22:00') AT TIME ZONE 'Asia/Kolkata'),
    'maintenance',
    'Court Flooring Resurfacing (Scheduled Outage)',
    'Estate Maintenance',
    'seed-badminton-maint'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444406',
    '33333333-3333-4333-8333-333333333305',
    '22222222-2222-4222-8222-222222222204',
    ((today_ist + time '06:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '22:00') AT TIME ZONE 'Asia/Kolkata'),
    0,
    'maintenance'
  ) ON CONFLICT (id) DO NOTHING;

  -- 6. Lab 3D printer confirmed print job: 10:00-12:00 IST (+15m cooldown)
  INSERT INTO bookings (id, user_id, starts_at, ends_at, status, purpose, team_tag, idempotency_key)
  VALUES (
    '33333333-3333-4333-8333-333333333306',
    '11111111-1111-4111-8111-111111111101',
    ((today_ist + time '10:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '12:00') AT TIME ZONE 'Asia/Kolkata'),
    'confirmed',
    'Rover Chassis Prototype Bracket',
    'Robotics Club',
    'seed-lab-print'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444407',
    '33333333-3333-4333-8333-333333333306',
    '22222222-2222-4222-8222-222222222207',
    ((today_ist + time '10:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '12:00') AT TIME ZONE 'Asia/Kolkata'),
    15,
    'confirmed'
  ) ON CONFLICT (id) DO NOTHING;

  -- Seed initial audit entry
  INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, resource_id, booking_id, detail, metadata)
  VALUES (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111103',
    'Sports Complex Admin',
    'admin',
    'seed.initialized',
    '22222222-2222-4222-8222-222222222204',
    '33333333-3333-4333-8333-333333333305',
    'Seeded 9 IITH resources and sample IST bookings including 1 expired hold and 1 renovation maintenance block.',
    '{"source": "seed.sql"}'::jsonb
  ) ON CONFLICT (id) DO NOTHING;
END $$;
