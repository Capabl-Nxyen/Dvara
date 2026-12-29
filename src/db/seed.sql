-- SlotLock Rooms Seed (7 lecture-hall rooms, relative strictly to now())
-- All personas use synthetic @example.org emails (zero real student data).

INSERT INTO users (id, email, full_name, roll_no, role, department) VALUES
  ('11111111-1111-4111-8111-111111111101', 'student@example.org',  'Aarav Kulkarni',  'CS23BTECH1101', 'student',  'Computer Science'),
  ('11111111-1111-4111-8111-111111111106', 'peer@example.org',     'Meera Iyer',      'EE23BTECH1104', 'student',  'Electrical Engineering'),
  ('11111111-1111-4111-8111-111111111102', 'faculty@example.org',  'Dr. Kavita Rao',  NULL,            'faculty',  'Computer Science'),
  ('11111111-1111-4111-8111-111111111105', 'faculty2@example.org', 'Dr. Rohan Menon', NULL,            'faculty',  'Electrical Engineering'),
  ('11111111-1111-4111-8111-111111111104', 'security@example.org', 'Security Desk',   NULL,            'security', 'Campus Security'),
  ('11111111-1111-4111-8111-111111111103', 'admin@example.org',    'Room Office',     NULL,            'admin',    'Academic Office')
ON CONFLICT (id) DO UPDATE SET
  email = EXCLUDED.email,
  full_name = EXCLUDED.full_name,
  roll_no = EXCLUDED.roll_no,
  role = EXCLUDED.role,
  department = EXCLUDED.department;

-- 7 lecture-hall rooms only (LH-1 to LH-6, Seminar Hall)
INSERT INTO resources (id, slug, name, location_label, capacity, has_projector, buffer_minutes, is_operational, status_note) VALUES
  ('22222222-2222-4222-8222-222222222201', 'lh-1',         'LH-1',         'Block A, Ground Floor', 120, true,  0, true,  NULL),
  ('22222222-2222-4222-8222-222222222202', 'lh-2',         'LH-2',         'Block A, Ground Floor', 120, true,  0, true,  NULL),
  ('22222222-2222-4222-8222-222222222203', 'lh-3',         'LH-3',         'Block B, First Floor',   60, true,  0, true,  NULL),
  ('22222222-2222-4222-8222-222222222204', 'lh-4',         'LH-4',         'Block B, First Floor',   60, false, 0, true,  NULL),
  ('22222222-2222-4222-8222-222222222205', 'lh-5',         'LH-5',         'Block C, First Floor',   40, true,  0, true,  NULL),
  ('22222222-2222-4222-8222-222222222206', 'lh-6',         'LH-6',         'Block C, Second Floor',  40, false, 0, true,  NULL),
  ('22222222-2222-4222-8222-222222222207', 'seminar-hall', 'Seminar Hall', 'Block A, Second Floor', 200, true,  0, true,  NULL)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  location_label = EXCLUDED.location_label,
  capacity = EXCLUDED.capacity,
  has_projector = EXCLUDED.has_projector,
  buffer_minutes = EXCLUDED.buffer_minutes,
  is_operational = EXCLUDED.is_operational,
  status_note = EXCLUDED.status_note;

DO $$
DECLARE
  today_ist    DATE := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  floor_hh     TIMESTAMPTZ := date_trunc('hour', now()) + floor(extract(minute FROM now()) / 30) * interval '30 minutes';
  open_s       TIMESTAMPTZ;
  open_ist_min INT;
BEGIN
  -- Pick the half-hour whose [s - 15m, s + 20m] key pickup window contains now()
  IF now() BETWEEN floor_hh - interval '15 minutes' AND floor_hh + interval '20 minutes' THEN
    open_s := floor_hh;
  ELSE
    open_s := floor_hh + interval '30 minutes';
  END IF;
  open_ist_min := (extract(hour FROM (open_s AT TIME ZONE 'Asia/Kolkata')) * 60
                 + extract(minute FROM (open_s AT TIME ZONE 'Asia/Kolkata')))::int;

  -- 1. Demo student's ONLY booking: approved & pickup window OPEN right now (skipped outside 8am-10pm IST)
  IF open_ist_min >= 480 AND open_ist_min <= 1260 THEN
    INSERT INTO bookings (
      id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
      av_needed, cost_estimate_inr, cost_breakdown, status, purpose,
      decision_reason, decided_at, decided_by,
      key_code, key_valid_from, key_valid_until, idempotency_key
    ) VALUES (
      '33333333-3333-4333-8333-333333333303',
      '11111111-1111-4111-8111-111111111101',
      '11111111-1111-4111-8111-111111111102',
      'CS23BTECH1101', 'Computer Science',
      open_s, open_s + interval '60 minutes',
      true, 534, '{"note":"Open key pickup demo"}'::jsonb,
      'confirmed', 'Lambda hackathon team sync',
      'Approved for club meeting', now() - interval '2 hours', '11111111-1111-4111-8111-111111111102',
      '482715',
      open_s - interval '15 minutes',
      open_s + interval '20 minutes',
      'seed-lh5-open-window'
    ) ON CONFLICT (id) DO NOTHING;

    INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
    VALUES ('44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222205',
            open_s, open_s + interval '60 minutes', 0, 'confirmed')
    ON CONFLICT (id) DO NOTHING;
  END IF;

  -- All remaining samples belong to peer@example.org / admin@example.org so lapsing seed rows
  -- NEVER suspend the demo student.

  -- 2. Returned (fine) on LH-1 (now-4h to now-3h)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by,
    key_returned_at, key_returned_by, room_condition, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333301',
    '11111111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111102',
    'EE23BTECH1104', 'Electrical Engineering',
    date_trunc('minute', now() - interval '4 hours'),
    date_trunc('minute', now() - interval '3 hours'),
    true, 0, 'returned', 'Algorithms study group session',
    'Approved', now() - interval '12 hours', '11111111-1111-4111-8111-111111111102',
    '248190',
    date_trunc('minute', now() - interval '255 minutes'),
    date_trunc('minute', now() - interval '220 minutes'),
    date_trunc('minute', now() - interval '245 minutes'), '11111111-1111-4111-8111-111111111104',
    date_trunc('minute', now() - interval '182 minutes'), '11111111-1111-4111-8111-111111111104',
    'fine', 'seed-lh1-returned'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201',
          date_trunc('minute', now() - interval '4 hours'), date_trunc('minute', now() - interval '3 hours'), 0, 'returned')
  ON CONFLICT (id) DO NOTHING;

  -- 3. Overdue key_out on LH-1 (ended 40m ago)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333302',
    '11111111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111102',
    'EE23BTECH1104', 'Electrical Engineering',
    date_trunc('minute', now() - interval '100 minutes'),
    date_trunc('minute', now() - interval '40 minutes'),
    false, 0, 'key_out', 'Robotics wiring workshop',
    'Approved', now() - interval '8 hours', '11111111-1111-4111-8111-111111111102',
    '519304',
    date_trunc('minute', now() - interval '115 minutes'),
    date_trunc('minute', now() - interval '80 minutes'),
    date_trunc('minute', now() - interval '105 minutes'), '11111111-1111-4111-8111-111111111104',
    'seed-lh1-overdue'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201',
          date_trunc('minute', now() - interval '100 minutes'), date_trunc('minute', now() - interval '40 minutes'), 0, 'key_out')
  ON CONFLICT (id) DO NOTHING;

  -- 4. Next confirmed booking on LH-1 (receives overdue warning because #3 is still out!)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333304',
    '11111111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111102',
    'EE23BTECH1104', 'Electrical Engineering',
    date_trunc('minute', now() + interval '90 minutes'),
    date_trunc('minute', now() + interval '150 minutes'),
    true, 534, 'confirmed', 'Systems reading group',
    'Approved', now() - interval '2 hours', '11111111-1111-4111-8111-111111111102',
    '731504',
    date_trunc('minute', now() + interval '75 minutes'),
    date_trunc('minute', now() + interval '110 minutes'),
    'seed-lh1-warned-next'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444404', '33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222201',
          date_trunc('minute', now() + interval '90 minutes'), date_trunc('minute', now() + interval '150 minutes'), 0, 'confirmed')
  ON CONFLICT (id) DO NOTHING;

  -- 5. Active key_out (NOT overdue) on LH-6 (now-25m to now+35m)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333308',
    '11111111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111102',
    'EE23BTECH1104', 'Electrical Engineering',
    date_trunc('minute', now() - interval '25 minutes'),
    date_trunc('minute', now() + interval '35 minutes'),
    false, 0, 'key_out', 'Design club critique',
    'Approved', now() - interval '4 hours', '11111111-1111-4111-8111-111111111102',
    '604218',
    date_trunc('minute', now() - interval '40 minutes'),
    date_trunc('minute', now() - interval '5 minutes'),
    date_trunc('minute', now() - interval '20 minutes'), '11111111-1111-4111-8111-111111111104',
    'seed-lh6-active-key-out'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444408', '33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222206',
          date_trunc('minute', now() - interval '25 minutes'), date_trunc('minute', now() + interval '35 minutes'), 0, 'key_out')
  ON CONFLICT (id) DO NOTHING;

  -- 6. Request waiting for demo faculty (Dr. Kavita Rao) on LH-2 (belongs to peer)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, hold_expires_at, purpose, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333305',
    '11111111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111102',
    'EE23BTECH1104', 'Electrical Engineering',
    date_trunc('minute', now() + interval '4 hours'),
    date_trunc('minute', now() + interval '5 hours'),
    false, 217, 'held',
    now() + interval '2 hours',
    'Coding club mock interview prep', 'seed-lh2-pending-kavita'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444405', '33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222202',
          date_trunc('minute', now() + interval '4 hours'), date_trunc('minute', now() + interval '5 hours'), 0, 'held')
  ON CONFLICT (id) DO NOTHING;

  -- 7. Request waiting for Dr. Rohan Menon on LH-3 (hidden from Dr. Kavita Rao!)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, hold_expires_at, purpose, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333306',
    '11111111-1111-4111-8111-111111111106',
    '11111111-1111-4111-8111-111111111105',
    'EE23BTECH1104', 'Electrical Engineering',
    date_trunc('minute', now() + interval '6 hours'),
    date_trunc('minute', now() + interval '7 hours'),
    true, 534, 'held',
    now() + interval '4 hours',
    'IEEE hardware talk rehearsal', 'seed-lh3-pending-rohan'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444406', '33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222203',
          date_trunc('minute', now() + interval '6 hours'), date_trunc('minute', now() + interval '7 hours'), 0, 'held')
  ON CONFLICT (id) DO NOTHING;

  -- 8. Maintenance block on LH-4 (cross-hatch Blocked ribbon pattern)
  INSERT INTO bookings (
    id, user_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, purpose, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333307',
    '11111111-1111-4111-8111-111111111103',
    NULL, 'Academic Office',
    date_trunc('minute', now() - interval '2 hours'),
    date_trunc('minute', now() + interval '6 hours'),
    false, 0, 'maintenance', 'Acoustic panel repair', 'seed-lh4-maintenance'
  ) ON CONFLICT (id) DO NOTHING;
  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES ('44444444-4444-4444-8444-444444444407', '33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222204',
          date_trunc('minute', now() - interval '2 hours'), date_trunc('minute', now() + interval '6 hours'), 0, 'maintenance')
  ON CONFLICT (id) DO NOTHING;

  -- 1 historical strike on peer@example.org (so demo student never accumulates seed strikes)
  INSERT INTO strikes (id, user_id, booking_id, reason, created_at)
  VALUES (
    '66666666-6666-4666-8666-666666666601',
    '11111111-1111-4111-8111-111111111106',
    NULL,
    'Previous semester: room left uncleaned after club meeting',
    now() - interval '9 days'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO demo_meta (key, value, updated_at)
  VALUES ('last_reset_ist_date', today_ist::text, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, resource_id, booking_id, detail, metadata)
  VALUES (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111103',
    'Room Office', 'admin', 'seed.initialized',
    '22222222-2222-4222-8222-222222222201',
    NULL,
    'Seeded 7 rooms relative to now(): open key window (when 8am-10pm IST), pending request, active key_out, overdue + warned next booking, and returned.',
    '{"branch":"rooms"}'::jsonb
  ) ON CONFLICT (id) DO NOTHING;
END $$;
