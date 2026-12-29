-- SlotLock Rooms Seed (7 lecture-hall classrooms + 4 demo roles + 2nd faculty)
-- All personas use synthetic @example.org emails (zero real student data).

INSERT INTO users (id, email, full_name, roll_no, role, department) VALUES
  ('11111111-1111-4111-8111-111111111101', 'student@example.org',  'Aarav Kulkarni',  'CS23BTECH1101', 'student',  'Computer Science'),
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
  tomorrow_ist DATE := today_ist + 1;
  day2_ist     DATE := today_ist + 2;
  handover_s   TIMESTAMPTZ := date_trunc('minute', now() + interval '5 minutes');
  handover_e   TIMESTAMPTZ := date_trunc('minute', now() + interval '65 minutes');
BEGIN
  -- 1. Returned earlier today on LH-1 (fine)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, cost_breakdown, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by,
    key_returned_at, key_returned_by, room_condition, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333301',
    '11111111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111102',
    'CS23BTECH1101', 'Computer Science',
    ((today_ist + time '10:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '12:00') AT TIME ZONE 'Asia/Kolkata'),
    true, 0, '{"note":"Daytime working hours"}'::jsonb,
    'returned', 'Algorithms study group session',
    'Approved for academic review', now() - interval '12 hours', '11111111-1111-4111-8111-111111111102',
    '248190',
    ((today_ist + time '09:45') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '10:20') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '09:55') AT TIME ZONE 'Asia/Kolkata'), '11111111-1111-4111-8111-111111111104',
    ((today_ist + time '11:58') AT TIME ZONE 'Asia/Kolkata'), '11111111-1111-4111-8111-111111111104',
    'fine', 'seed-lh1-returned'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444401', '33333333-3333-4333-8333-333333333301', '22222222-2222-4222-8222-222222222201',
    ((today_ist + time '10:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '12:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'returned'
  ) ON CONFLICT (id) DO NOTHING;

  -- 2. Overdue key_out on LH-1 (ended 40 min ago -> triggers overdue warning for next booking!)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, cost_breakdown, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, key_issued_at, key_issued_by, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333302',
    '11111111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111102',
    'CS23BTECH1101', 'Computer Science',
    date_trunc('minute', now() - interval '100 minutes'),
    date_trunc('minute', now() - interval '40 minutes'),
    false, 0, '{"note":"Demo overdue handover"}'::jsonb,
    'key_out', 'Robotics club wiring workshop',
    'Approved', now() - interval '8 hours', '11111111-1111-4111-8111-111111111102',
    '519304',
    date_trunc('minute', now() - interval '115 minutes'),
    date_trunc('minute', now() - interval '80 minutes'),
    date_trunc('minute', now() - interval '105 minutes'), '11111111-1111-4111-8111-111111111104',
    'seed-lh1-overdue'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444402', '33333333-3333-4333-8333-333333333302', '22222222-2222-4222-8222-222222222201',
    date_trunc('minute', now() - interval '100 minutes'),
    date_trunc('minute', now() - interval '40 minutes'), 0, 'key_out'
  ) ON CONFLICT (id) DO NOTHING;

  -- 3. Confirmed booking ready for immediate Security Desk handover on LH-5 (code: 482715)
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
    handover_s, handover_e,
    true, 534, '{"note":"1 hr after 5 pm + AV estimate"}'::jsonb,
    'confirmed', 'Lambda hackathon team sync',
    'Approved for club project meeting', now() - interval '3 hours', '11111111-1111-4111-8111-111111111102',
    '482715',
    handover_s - interval '15 minutes',
    handover_s + interval '20 minutes',
    'seed-lh5-ready-code'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444403', '33333333-3333-4333-8333-333333333303', '22222222-2222-4222-8222-222222222205',
    handover_s, handover_e, 0, 'confirmed'
  ) ON CONFLICT (id) DO NOTHING;

  -- 4. Confirmed booking tomorrow on LH-1 (shows overdue warning because LH-1 key from #2 is still out)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, cost_breakdown, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333304',
    '11111111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111102',
    'CS23BTECH1101', 'Computer Science',
    ((tomorrow_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '20:00') AT TIME ZONE 'Asia/Kolkata'),
    true, 1068, '{"note":"2 hrs after 5 pm + AV"}'::jsonb,
    'confirmed', 'Systems reading group',
    'Recommended by faculty', now() - interval '2 hours', '11111111-1111-4111-8111-111111111102',
    '731504',
    ((tomorrow_ist + time '17:45') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '18:20') AT TIME ZONE 'Asia/Kolkata'),
    'seed-lh1-tomorrow'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444404', '33333333-3333-4333-8333-333333333304', '22222222-2222-4222-8222-222222222201',
    ((tomorrow_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '20:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'confirmed'
  ) ON CONFLICT (id) DO NOTHING;

  -- 5. Pending request naming Dr. Kavita Rao (LH-2, tomorrow 16:00-18:00)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, cost_breakdown, status, hold_expires_at,
    purpose, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333305',
    '11111111-1111-4111-8111-111111111101',
    '11111111-1111-4111-8111-111111111102',
    'CS23BTECH1101', 'Computer Science',
    ((tomorrow_ist + time '16:00') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    false, 217, '{"note":"1 hr after 5 pm, no AV"}'::jsonb,
    'held',
    LEAST(now() + interval '24 hours', ((tomorrow_ist + time '14:00') AT TIME ZONE 'Asia/Kolkata')),
    'Coding club mock interview prep', 'seed-lh2-pending-kavita'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444405', '33333333-3333-4333-8333-333333333305', '22222222-2222-4222-8222-222222222202',
    ((tomorrow_ist + time '16:00') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'held'
  ) ON CONFLICT (id) DO NOTHING;

  -- 6. Pending request naming Dr. Rohan Menon (LH-3, day+2 18:00-19:00) — hidden from Dr. Kavita Rao!
  -- Uses admin user_id so Aarav (student) starts with only 1 open held request (can still request 1 more before hitting quota 2).
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, cost_breakdown, status, hold_expires_at,
    purpose, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333306',
    '11111111-1111-4111-8111-111111111103',
    '11111111-1111-4111-8111-111111111105',
    'EE23BTECH1108', 'Electrical Engineering',
    ((day2_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    ((day2_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
    true, 534, '{"note":"1 hr after 5 pm + AV"}'::jsonb,
    'held',
    LEAST(now() + interval '24 hours', ((day2_ist + time '16:00') AT TIME ZONE 'Asia/Kolkata')),
    'IEEE hardware talk rehearsal', 'seed-lh3-pending-rohan'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444406', '33333333-3333-4333-8333-333333333306', '22222222-2222-4222-8222-222222222203',
    ((day2_ist + time '18:00') AT TIME ZONE 'Asia/Kolkata'),
    ((day2_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'held'
  ) ON CONFLICT (id) DO NOTHING;

  -- 7. Maintenance block on LH-4 today (shows cross-hatch "blocked" ribbon pattern)
  INSERT INTO bookings (
    id, user_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, status, purpose, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333307',
    '11111111-1111-4111-8111-111111111103',
    NULL, 'Academic Office',
    ((today_ist + time '08:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '22:00') AT TIME ZONE 'Asia/Kolkata'),
    false, 0, 'maintenance', 'Acoustic panel repair', 'seed-lh4-maintenance'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444407', '33333333-3333-4333-8333-333333333307', '22222222-2222-4222-8222-222222222204',
    ((today_ist + time '08:00') AT TIME ZONE 'Asia/Kolkata'),
    ((today_ist + time '22:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'maintenance'
  ) ON CONFLICT (id) DO NOTHING;

  -- 8. Seminar Hall confirmed booking tomorrow evening (shows booked ribbon & cost estimate)
  INSERT INTO bookings (
    id, user_id, faculty_id, roll_no, department, starts_at, ends_at,
    av_needed, cost_estimate_inr, cost_breakdown, status, purpose,
    decision_reason, decided_at, decided_by,
    key_code, key_valid_from, key_valid_until, idempotency_key
  ) VALUES (
    '33333333-3333-4333-8333-333333333308',
    '11111111-1111-4111-8111-111111111103',
    '11111111-1111-4111-8111-111111111102',
    NULL, 'Academic Office',
    ((tomorrow_ist + time '17:00') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'),
    true, 1068, '{"note":"2 hrs after 5 pm + AV"}'::jsonb,
    'confirmed', 'Open seminar: distributed systems',
    'Approved', now() - interval '5 hours', '11111111-1111-4111-8111-111111111102',
    '604218',
    ((tomorrow_ist + time '16:45') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '17:20') AT TIME ZONE 'Asia/Kolkata'),
    'seed-seminar-tomorrow'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO booking_allocations (id, booking_id, resource_id, starts_at, ends_at, buffer_minutes, status)
  VALUES (
    '44444444-4444-4444-8444-444444444408', '33333333-3333-4333-8333-333333333308', '22222222-2222-4222-8222-222222222207',
    ((tomorrow_ist + time '17:00') AT TIME ZONE 'Asia/Kolkata'),
    ((tomorrow_ist + time '19:00') AT TIME ZONE 'Asia/Kolkata'), 0, 'confirmed'
  ) ON CONFLICT (id) DO NOTHING;

  -- 1 historical strike for Aarav so judges see strike UI immediately (still < 3 so student can book!)
  INSERT INTO strikes (id, user_id, booking_id, reason, created_at)
  VALUES (
    '66666666-6666-4666-8666-666666666601',
    '11111111-1111-4111-8111-111111111101',
    NULL,
    'Previous semester: room left uncleaned after club meeting',
    now() - interval '9 days'
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO audit_logs (id, actor_id, actor_name, actor_role, action, resource_id, booking_id, detail, metadata)
  VALUES (
    '55555555-5555-4555-8555-555555555501',
    '11111111-1111-4111-8111-111111111103',
    'Room Office', 'admin', 'seed.initialized',
    '22222222-2222-4222-8222-222222222201',
    '33333333-3333-4333-8333-333333333303',
    'Seeded 7 lecture-hall rooms, 5 synthetic @example.org users, 8 sample bookings, and 1 historical strike.',
    '{"branch":"rooms"}'::jsonb
  ) ON CONFLICT (id) DO NOTHING;
END $$;
