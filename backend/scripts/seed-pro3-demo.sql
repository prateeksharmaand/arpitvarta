-- Dummy activity for the demo professional pro3@arpitvarta.com (Dr. Kavita Rao), so every
-- professional-app page has something to show. Clients are the seeded *@seed.counsela.local users.
-- Safe to re-run: it first removes what an earlier run added (all rows are tagged: consultations
-- notes 'demo:pro3', bookings 'DEMO-…', withdrawals payout id 'demo_seed', live stream_key 'demo',
-- notifications data.demo).
BEGIN;

CREATE TEMP TABLE _p ON COMMIT DROP AS
SELECT p.id AS pro_id, p.user_id AS pro_user,
       p.per_minute_rate_chat AS r_chat, p.per_minute_rate_call AS r_voice,
       COALESCE(p.per_minute_rate_video, p.per_minute_rate_call * 1.5) AS r_video
FROM professionals p JOIN users u ON u.id = p.user_id WHERE u.email = 'pro3@arpitvarta.com';

CREATE TEMP TABLE _c ON COMMIT DROP AS
SELECT id, name, ROW_NUMBER() OVER (ORDER BY created_at) AS n
FROM users WHERE email LIKE '%@seed.counsela.local' ORDER BY created_at LIMIT 8;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM _p) THEN RAISE EXCEPTION 'pro3@arpitvarta.com not found'; END IF;
  IF (SELECT COUNT(*) FROM _c) < 4 THEN RAISE EXCEPTION 'seed clients missing'; END IF;
END $$;

-- ── Remove an earlier run ─────────────────────────────────────────────────
DELETE FROM consultation_messages WHERE consultation_id IN (SELECT id FROM consultations WHERE notes = 'demo:pro3');
DELETE FROM professional_reviews  WHERE consultation_id IN (SELECT id FROM consultations WHERE notes = 'demo:pro3');
DELETE FROM thread_messages WHERE thread_id IN (SELECT id FROM chat_threads WHERE professional_id = (SELECT pro_id FROM _p) AND user_id IN (SELECT id FROM _c));
DELETE FROM chat_threads WHERE professional_id = (SELECT pro_id FROM _p) AND user_id IN (SELECT id FROM _c);
DELETE FROM scheduled_sessions WHERE booking_no LIKE 'DEMO-%';
DELETE FROM consultations WHERE notes = 'demo:pro3';
DELETE FROM withdrawal_requests WHERE professional_id = (SELECT pro_id FROM _p) AND (razorpay_payout_id = 'demo_seed' OR remarks = 'demo');
DELETE FROM professional_online_sessions WHERE professional_id = (SELECT pro_id FROM _p) AND ended_at < DATE_TRUNC('day', NOW());
DELETE FROM live_tips WHERE session_id IN (SELECT id FROM live_sessions WHERE stream_key = 'demo');
DELETE FROM live_sessions WHERE stream_key = 'demo';
DELETE FROM post_likes WHERE post_id IN (SELECT id FROM community_posts WHERE professional_id = (SELECT pro_id FROM _p));
DELETE FROM post_comments WHERE post_id IN (SELECT id FROM community_posts WHERE professional_id = (SELECT pro_id FROM _p));
DELETE FROM community_posts WHERE professional_id = (SELECT pro_id FROM _p);
DELETE FROM user_notifications WHERE user_id = (SELECT pro_user FROM _p) AND data->>'demo' = '1';

-- ── Completed consultations: 30 days, 1–2 a day, a few more this week ────
CREATE TEMP TABLE _k ON COMMIT DROP AS
SELECT g AS i,
       (ARRAY['chat','chat','voice','chat','video','voice'])[1 + g % 6] AS type,
       (SELECT id FROM _c WHERE n = 1 + (g * 3) % (SELECT COUNT(*) FROM _c)) AS client,
       -- day offset: g 0..9 fall in the last 2 days (this week's chart), the rest spread over 30 days
       CASE WHEN g < 4 THEN 0 WHEN g < 9 THEN 1 ELSE 2 + (g * 7) % 28 END AS days_ago,
       (9 + (g * 5) % 12) AS hour,
       (4 + (g * 7) % 19) AS minutes
FROM generate_series(0, 27) g;

INSERT INTO consultations (user_id, professional_id, type, status, started_at, ended_at, duration_seconds,
  per_minute_rate, total_amount, user_wallet_deducted, professional_earning, platform_fee, notes, created_at,
  end_reason, ended_by)
SELECT k.client, p.pro_id, k.type, 'completed',
       t.at, t.at + make_interval(mins => k.minutes, secs => 20), k.minutes * 60 + 20,
       r.rate, r.rate * k.minutes, r.rate * k.minutes, ROUND(r.rate * k.minutes * 0.8, 2), ROUND(r.rate * k.minutes * 0.2, 2),
       'demo:pro3', t.at - interval '40 seconds',
       CASE WHEN k.i = 11 THEN 'user_disconnected' WHEN k.i % 3 = 0 THEN 'professional_ended' ELSE 'user_ended' END,
       CASE WHEN k.i % 3 = 0 THEN 'professional' ELSE 'user' END
FROM _k k CROSS JOIN _p p
-- Today's few are in the last hours; older ones fall in the IST working day (03–15 UTC)
CROSS JOIN LATERAL (SELECT CASE WHEN k.days_ago = 0
                         THEN NOW() - make_interval(hours => 1 + k.i, mins => k.i * 7)
                         ELSE DATE_TRUNC('day', NOW()) - make_interval(days => k.days_ago)
                              + make_interval(hours => 3 + k.hour % 12, mins => (k.i * 13) % 50)
                       END AS at) t
CROSS JOIN LATERAL (SELECT CASE k.type WHEN 'chat' THEN p.r_chat WHEN 'voice' THEN p.r_voice ELSE p.r_video END AS rate) r;

-- Requests that never started: missed and declined (Performance page)
INSERT INTO consultations (user_id, professional_id, type, status, per_minute_rate, total_amount, professional_earning,
  notes, created_at, ended_at, end_reason, ended_by)
SELECT (SELECT id FROM _c WHERE n = 1 + g % (SELECT COUNT(*) FROM _c)), p.pro_id,
       (ARRAY['chat','voice','chat','voice'])[g + 1], 'cancelled', p.r_chat, 0, 0, 'demo:pro3',
       NOW() - make_interval(days => 2 + g * 4, hours => g), NOW() - make_interval(days => 2 + g * 4, hours => g) + interval '1 minute',
       (ARRAY['timeout','declined','cancelled','declined'])[g + 1],
       (ARRAY['system','professional','user','professional'])[g + 1]
FROM generate_series(0, 3) g CROSS JOIN _p p;

-- Chat lines for the chat consultations
INSERT INTO consultation_messages (consultation_id, sender_id, sender_type, message_type, content, is_read, created_at)
SELECT c.id, CASE WHEN m.who = 'user' THEN c.user_id ELSE p.pro_user END, m.who, 'text', m.txt, TRUE,
       c.started_at + make_interval(secs => m.ord * 45)
FROM consultations c CROSS JOIN _p p
CROSS JOIN LATERAL (VALUES
  (1, 'user', 'Hello doctor, I have had a mild fever and headache since yesterday.'),
  (2, 'professional', 'Hello! I am sorry to hear that. Any cough, body ache or sore throat?'),
  (3, 'user', 'Slight body ache, no cough. Temperature was 100.2 last night.'),
  (4, 'professional', 'Rest well, drink plenty of fluids and take paracetamol 500 mg if it goes above 100. Check your temperature twice a day.'),
  (5, 'user', 'Okay, thank you. Should I get any test done?'),
  (6, 'professional', 'If the fever lasts beyond 3 days, please get a CBC test and message me the report. Take care!')
) AS m(ord, who, txt)
WHERE c.notes = 'demo:pro3' AND c.type = 'chat' AND c.status = 'completed';

-- Reviews on most completed consultations
INSERT INTO professional_reviews (professional_id, user_id, consultation_id, rating, review_text, is_anonymous, created_at)
SELECT c.professional_id, c.user_id, c.id,
       (ARRAY[5,5,4,5,4,5,3,5])[1 + (ROW_NUMBER() OVER (ORDER BY c.started_at))::int % 8],
       (ARRAY['Very patient and explained everything clearly.', 'Quick response and practical advice. Feeling much better.',
              'Helpful consultation, would recommend.', 'Dr. Rao listened carefully and did not rush me.',
              'Good advice on diet and medicines.', 'Excellent! Cleared all my doubts.', 'Okay, call dropped once but she called back.',
              'Very kind and knowledgeable doctor.'])[1 + (ROW_NUMBER() OVER (ORDER BY c.started_at))::int % 8],
       (ROW_NUMBER() OVER (ORDER BY c.started_at)) % 7 = 0,
       c.ended_at + interval '10 minutes'
FROM consultations c
WHERE c.notes = 'demo:pro3' AND c.status = 'completed' AND EXTRACT(MINUTE FROM c.started_at)::int % 4 <> 3;

-- ── Chat threads (Chats tab) ──────────────────────────────────────────────
INSERT INTO chat_threads (user_id, professional_id, created_at)
SELECT DISTINCT c.user_id, c.professional_id, MIN(c.created_at) OVER (PARTITION BY c.user_id)
FROM consultations c WHERE c.notes = 'demo:pro3' AND c.status = 'completed';

INSERT INTO thread_messages (thread_id, consultation_id, sender_id, sender_role, message, message_type, created_at)
SELECT t.id, m.consultation_id, m.sender_id, m.sender_type, m.content, 'text', m.created_at
FROM consultation_messages m
JOIN consultations c ON c.id = m.consultation_id AND c.notes = 'demo:pro3'
JOIN chat_threads t ON t.user_id = c.user_id AND t.professional_id = c.professional_id;

UPDATE chat_threads t SET last_message = x.message, last_message_at = x.created_at,
       unread_count = CASE WHEN x.created_at > NOW() - interval '2 days' THEN 1 ELSE 0 END
FROM (SELECT DISTINCT ON (thread_id) thread_id, message, created_at FROM thread_messages ORDER BY thread_id, created_at DESC) x
WHERE x.thread_id = t.id AND t.professional_id = (SELECT pro_id FROM _p);
-- Threads with only calls still need a preview line
UPDATE chat_threads t SET last_message = 'Voice consultation', last_message_at = c.ended_at
FROM (SELECT DISTINCT ON (user_id) user_id, ended_at FROM consultations WHERE notes = 'demo:pro3' AND status = 'completed' ORDER BY user_id, ended_at DESC) c
WHERE t.user_id = c.user_id AND t.professional_id = (SELECT pro_id FROM _p) AND t.last_message IS NULL;

-- ── Online hours (Performance) ─────────────────────────────────────────────
INSERT INTO professional_online_sessions (professional_id, started_at, ended_at)
SELECT p.pro_id, s, s + make_interval(hours => 2 + d % 4, mins => (d * 17) % 60)
FROM _p p, generate_series(1, 21) d,
     LATERAL (SELECT (DATE_TRUNC('day', NOW()) - make_interval(days => d) + interval '4 hours') AS s) x
WHERE d % 6 <> 5;

-- ── Withdrawals and payout details (Earnings & Wallet) ───────────────────
INSERT INTO professional_payout_details (professional_id, method, upi_id)
SELECT pro_id, 'upi', 'kavitarao@okaxis' FROM _p
WHERE NOT EXISTS (SELECT 1 FROM professional_payout_details d WHERE d.professional_id = (SELECT pro_id FROM _p));

INSERT INTO withdrawal_requests (professional_id, amount, method, status, process_after, processed_at, razorpay_payout_id, requested_at)
SELECT pro_id, 1500, 'upi', 'completed', NOW() - interval '11 days', NOW() - interval '10 days', 'demo_seed', NOW() - interval '12 days' FROM _p
UNION ALL
SELECT pro_id, 800, 'upi', 'pending', NOW() + interval '2 days', NULL, 'demo_seed', NOW() - interval '1 day' FROM _p;

-- Totals on the professional's card: rating, counts, minutes, balance (earned − withdrawn)
UPDATE professionals p SET
  rating = COALESCE((SELECT ROUND(AVG(rating)::numeric, 1) FROM professional_reviews WHERE professional_id = p.id), p.rating),
  review_count = (SELECT COUNT(*) FROM professional_reviews WHERE professional_id = p.id),
  total_consultations = (SELECT COUNT(*) FROM consultations WHERE professional_id = p.id AND status = 'completed'),
  total_minutes = (SELECT COALESCE(SUM(duration_seconds), 0) / 60 FROM consultations WHERE professional_id = p.id AND status = 'completed'),
  wallet_balance = (SELECT COALESCE(SUM(professional_earning), 0) FROM consultations WHERE professional_id = p.id AND professional_earning > 0)
                 - (SELECT COALESCE(SUM(amount), 0) FROM withdrawal_requests WHERE professional_id = p.id AND status <> 'rejected'),
  updated_at = NOW()
WHERE p.id = (SELECT pro_id FROM _p);

-- ── Advance bookings (My bookings): 2 upcoming confirmed, 1 done, 2 open to apply for ──
INSERT INTO scheduled_sessions (booking_no, user_id, type, duration_minutes, scheduled_at, language, topic, notes, price,
  amount_paid, professional_share_percent, status, professional_id, assigned_at, professional_earning, used_seconds, completed_at, created_at)
SELECT 'DEMO-' || LPAD(g::text, 4, '0'),
       (SELECT id FROM _c WHERE n = 1 + (g + 2) % (SELECT COUNT(*) FROM _c)),
       (ARRAY['video','voice','chat','voice','video'])[g], (ARRAY[30,15,20,30,15])[g],
       (ARRAY[NOW() + interval '1 day 3 hours', NOW() + interval '3 days 5 hours', NOW() - interval '4 days',
              NOW() + interval '2 days 2 hours', NOW() + interval '5 days'])[g],
       'English',
       (ARRAY['Follow-up on thyroid report', 'Diet plan for diabetes', 'Skin allergy consultation',
              'Second opinion on blood pressure medicines', 'Child vaccination schedule'])[g],
       (ARRAY['Please review my TSH report from last week.', NULL, 'Rashes on both arms for a week.', NULL, NULL])[g],
       (ARRAY[600,300,400,600,300])[g], (ARRAY[600,300,400,600,300])[g], 80,
       (ARRAY['assigned','assigned','completed','open','open'])[g],
       CASE WHEN g <= 3 THEN (SELECT pro_id FROM _p) END,
       CASE WHEN g <= 3 THEN NOW() - interval '6 days' END,
       CASE WHEN g = 3 THEN 320 ELSE 0 END, CASE WHEN g = 3 THEN 1140 ELSE 0 END, CASE WHEN g = 3 THEN NOW() - interval '4 days' + interval '20 minutes' END,
       NOW() - interval '7 days'
FROM generate_series(1, 5) g;

-- ── Live sessions with viewers and tips (Live tab) ──────────────────────────
INSERT INTO live_sessions (professional_id, title, description, stream_key, agora_channel, status, viewer_count, peak_viewer_count,
  total_tips, scheduled_at, started_at, ended_at, duration_seconds, created_at)
SELECT pro_id, v.title, v.descr, 'demo', 'demo-' || md5(v.title), v.status, 0, v.peak, v.tips,
       v.sched, v.started, v.ended, EXTRACT(EPOCH FROM (v.ended - v.started))::int, COALESCE(v.started, NOW()) - interval '1 day'
FROM _p, (VALUES
  ('Monsoon fevers: when to worry', 'Live Q&A on viral fever, dengue and typhoid warning signs.', 'ended', 64, 450,
   NULL::timestamp, (NOW() - interval '9 days')::timestamp, (NOW() - interval '9 days' + interval '42 minutes')::timestamp),
  ('Managing blood sugar at home', 'Practical tips on diet, exercise and monitoring for people with diabetes.', 'ended', 38, 220,
   NULL, (NOW() - interval '3 days')::timestamp, (NOW() - interval '3 days' + interval '35 minutes')::timestamp),
  ('Winter skin care Q&A', 'Dry skin, eczema flare-ups and when to see a doctor.', 'scheduled', 0, 0,
   (NOW() + interval '2 days')::timestamp, NULL, NULL)
) AS v(title, descr, status, peak, tips, sched, started, ended);

INSERT INTO live_tips (session_id, user_id, amount, message, created_at)
SELECT ls.id, (SELECT id FROM _c WHERE n = 1 + g % (SELECT COUNT(*) FROM _c)), (ARRAY[50,100,20,100,50,30,100])[g],
       (ARRAY['Thank you doctor!', 'Very useful session', NULL, 'Please do more of these', 'Great tips', NULL, 'Thanks for answering my question'])[g],
       ls.started_at + make_interval(mins => g * 5)
FROM live_sessions ls, generate_series(1, 7) g
WHERE ls.stream_key = 'demo' AND ls.status = 'ended' AND (ls.total_tips > 300 OR g <= 4);
UPDATE live_sessions ls SET total_tips = (SELECT COALESCE(SUM(amount), 0) FROM live_tips WHERE session_id = ls.id)
WHERE ls.stream_key = 'demo' AND ls.status = 'ended';

-- ── Community posts by Dr. Rao, with likes and comments ──────────────────
INSERT INTO community_posts (user_id, professional_id, content, category, likes_count, comments_count, status, created_at)
SELECT p.pro_user, p.pro_id, v.content, v.cat, 0, 0, 'approved', NOW() - make_interval(days => v.d)
FROM _p p, (VALUES
  ('Reminder: a fever that lasts more than 3 days, or comes with a rash or bleeding gums, needs a blood test. Do not self-medicate with antibiotics.', 'health', 1),
  ('Small habit, big impact: a 20-minute walk after dinner helps keep blood sugar steady. Try it for two weeks and notice the difference.', 'wellness', 5),
  ('Many of you asked about flu shots — yes, adults above 50 and anyone with diabetes, asthma or heart disease should take the yearly flu vaccine.', 'health', 12)
) AS v(content, cat, d);

INSERT INTO post_likes (user_id, post_id, created_at)
SELECT c.id, cp.id, cp.created_at + make_interval(hours => c.n::int)
FROM community_posts cp CROSS JOIN _c c
WHERE cp.professional_id = (SELECT pro_id FROM _p) AND (c.n + EXTRACT(DAY FROM cp.created_at)::int) % 3 <> 0;

INSERT INTO post_comments (post_id, user_id, content, created_at)
SELECT cp.id, (SELECT id FROM _c WHERE n = 1 + g), (ARRAY['Thank you for sharing, doctor!', 'Very helpful, will follow this.', 'Is this safe during pregnancy?'])[g],
       cp.created_at + make_interval(hours => g * 3)
FROM community_posts cp, generate_series(1, 3) g
WHERE cp.professional_id = (SELECT pro_id FROM _p);

UPDATE community_posts cp SET
  likes_count = (SELECT COUNT(*) FROM post_likes WHERE post_id = cp.id),
  comments_count = (SELECT COUNT(*) FROM post_comments WHERE post_id = cp.id)
WHERE cp.professional_id = (SELECT pro_id FROM _p);

-- ── Notifications ─────────────────────────────────────────────────────────
INSERT INTO user_notifications (user_id, title, body, type, data, is_read, created_at)
SELECT p.pro_user, v.title, v.body, v.type, '{"demo":"1"}'::jsonb, v.read, NOW() - v.ago
FROM _p p, (VALUES
  ('New advance booking 📅', 'A video session for tomorrow is assigned to you: "Follow-up on thyroid report".', 'scheduled_session', FALSE, interval '3 hours'),
  ('You received a 5★ review ⭐', '"Very patient and explained everything clearly."', 'review', FALSE, interval '1 day'),
  ('Withdrawal requested', '₹800 to kavitarao@okaxis will be processed within 2 days.', 'withdrawal', TRUE, interval '1 day 2 hours'),
  ('Live session tips 🎉', 'You earned tips during "Managing blood sugar at home".', 'live', TRUE, interval '3 days'),
  ('Withdrawal completed ✅', '₹1,500 has been sent to kavitarao@okaxis.', 'withdrawal', TRUE, interval '10 days')
) AS v(title, body, type, read, ago);

-- Summary
SELECT
  (SELECT COUNT(*) FROM consultations WHERE notes = 'demo:pro3' AND status = 'completed') AS completed,
  (SELECT COUNT(*) FROM consultations WHERE notes = 'demo:pro3' AND status <> 'completed') AS missed_declined,
  (SELECT COUNT(*) FROM consultations WHERE notes = 'demo:pro3' AND created_at >= DATE_TRUNC('week', NOW())) AS this_week,
  (SELECT COUNT(*) FROM professional_reviews WHERE professional_id = (SELECT pro_id FROM _p)) AS reviews,
  (SELECT COUNT(*) FROM chat_threads WHERE professional_id = (SELECT pro_id FROM _p)) AS threads,
  (SELECT wallet_balance FROM professionals WHERE id = (SELECT pro_id FROM _p)) AS balance,
  (SELECT rating FROM professionals WHERE id = (SELECT pro_id FROM _p)) AS rating;

COMMIT;
