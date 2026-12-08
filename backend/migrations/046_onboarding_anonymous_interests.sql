-- 1. Onboarding slides shown before sign-in, managed from Admin → App Onboarding.
--    One set per app: 'user' (CounselA) and 'professional' (CounselA Pro).
CREATE TABLE IF NOT EXISTS onboarding_slides (
  id          SERIAL PRIMARY KEY,
  app         VARCHAR(20) NOT NULL CHECK (app IN ('user', 'professional')),
  icon        VARCHAR(16) NOT NULL DEFAULT '💼',
  image_url   TEXT,
  title       VARCHAR(120) NOT NULL,
  subtitle    TEXT NOT NULL DEFAULT '',
  pills       TEXT[] NOT NULL DEFAULT '{}',
  symbols     TEXT[] NOT NULL DEFAULT '{}',
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMP DEFAULT NOW(),
  updated_at  TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_onboarding_slides_app ON onboarding_slides (app, is_active, sort_order);

-- Start with the slides the apps used to have built in.
INSERT INTO onboarding_slides (app, icon, title, subtitle, pills, symbols, sort_order)
SELECT * FROM (VALUES
  ('user', '💼', E'Every Expert,\nOne Tap Away',
   'Doctors, lawyers, chartered accountants, therapists, coaches, tutors and more — all verified, all in one app.',
   ARRAY['Doctors','Lawyers','CAs & more'], ARRAY['🩺','⚖️','📊','💰','🧠','🎯','📚','🏋️','💻','📈','🏠','🐾'], 1),
  ('user', '🌟', E'Talk to Expert\nProfessionals',
   'Connect instantly with verified professionals via chat or call. Pay per minute — no appointments, no travel.',
   ARRAY['Chat','Voice calls','Pay per minute'], ARRAY['💬','📞','🎥','✅','⏱️','🔒','⭐','💳','📄','🗂️','🤝','✦'], 2),
  ('user', '💫', E'Not Sure Whom\nto Ask?',
   'Browse by profession, compare qualifications, ratings and rates, then pick the expert who fits.',
   ARRAY['Verified Experts','Live Q&A','Community'], ARRAY['🧑‍⚕️','✨','💡','🔍','🧭','📝','❓','✅','🎯','💬','⚡','✦'], 3),
  ('professional', '💼', E'Your Expertise,\nOnline',
   'Doctor, lawyer, CA, coach, tutor or any other expert — turn your skills into a flexible online practice on CounselA.',
   ARRAY['Any profession','Verified badge','Your rates'], ARRAY['🩺','⚖️','📊','💰','🧠','🎯','📚','🏋️','💻','📈','🏠','🐾'], 1),
  ('professional', '💬', E'Connect &\nConsult Instantly',
   'Receive consultation requests via live chat or voice call. Set your own availability and earn on your schedule.',
   ARRAY['Live Chat','Voice Call','Earn per minute'], ARRAY['💬','📞','🎥','✅','⏱️','🔒','⭐','💳','📄','🗂️','🤝','✦'], 2),
  ('professional', '💰', E'Grow Your\nPractice',
   'Build your reputation, go live to reach thousands, earn per minute, and track your earnings in one place.',
   ARRAY['Earn Per Minute','Go Live','Track Earnings'], ARRAY['📈','💰','⭐','🏆','📣','🎙️','💡','🚀','🤝','🎯','📅','✦'], 3)
) AS v(app, icon, title, subtitle, pills, symbols, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM onboarding_slides);

-- 2. Anonymous mode: professionals see "Anonymous XXXX" and no photo instead of the user's name.
ALTER TABLE users ADD COLUMN IF NOT EXISTS anonymous_mode BOOLEAN NOT NULL DEFAULT FALSE;

-- 3. The professional services a user is looking for (asked at sign-up), used for the home page.
ALTER TABLE users ADD COLUMN IF NOT EXISTS interest_category_ids INTEGER[] NOT NULL DEFAULT '{}';

-- 4. Links the user app opens for "Join as a Professional" when CounselA Pro is not installed.
INSERT INTO platform_settings (key, value) VALUES
  ('pro_app_android_url', '"https://play.google.com/store/apps/details?id=com.arpitvarta.pro"'::jsonb),
  ('pro_app_ios_url', '""'::jsonb)
ON CONFLICT (key) DO NOTHING;
