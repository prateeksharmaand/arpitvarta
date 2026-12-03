-- Coupons and advance (scheduled) consultation bookings.

-- ── Coupons ─────────────────────────────────────────────────────────────────
-- category:    what kind of offer it is (shown as a badge; filters in the admin panel)
-- applies_to:  where the code can be entered
-- discount_type:
--   percent       recharge → bonus % of the amount; elsewhere → % off (capped by max_discount)
--   flat          recharge → flat bonus ₹;          elsewhere → flat ₹ off
--   free_minutes  call/chat only → the first N minutes are free
-- max_uses NULL = unlimited; expires_at NULL = never expires. Each user can use a coupon once.
CREATE TABLE IF NOT EXISTS coupons (
  id SERIAL PRIMARY KEY,
  code VARCHAR(40) NOT NULL,
  title VARCHAR(120) NOT NULL,
  description TEXT,
  category VARCHAR(30) NOT NULL DEFAULT 'general'
    CHECK (category IN ('general', 'festival', 'scheduled_session', 'new_user', 'special')),
  festival_name VARCHAR(80),
  applies_to VARCHAR(30) NOT NULL
    CHECK (applies_to IN ('recharge', 'consultation', 'scheduled_session')),
  consultation_types TEXT[],              -- NULL = chat, voice and video
  discount_type VARCHAR(20) NOT NULL CHECK (discount_type IN ('percent', 'flat', 'free_minutes')),
  discount_value DECIMAL(10,2) NOT NULL CHECK (discount_value > 0),
  max_discount DECIMAL(10,2),             -- cap for percent coupons (NULL = no cap)
  min_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  max_uses INTEGER CHECK (max_uses IS NULL OR max_uses > 0),
  used_count INTEGER NOT NULL DEFAULT 0,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  show_on_home BOOLEAN NOT NULL DEFAULT TRUE,
  banner_color VARCHAR(20),
  created_by VARCHAR(100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT coupons_free_minutes_consult CHECK (discount_type <> 'free_minutes' OR applies_to = 'consultation'),
  CONSTRAINT coupons_percent_range CHECK (discount_type <> 'percent' OR discount_value <= 100),
  CONSTRAINT coupons_window CHECK (expires_at IS NULL OR expires_at > starts_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_coupons_code ON coupons (UPPER(code));
CREATE INDEX IF NOT EXISTS idx_coupons_live ON coupons (is_active, starts_at, expires_at);

-- One row per (coupon, user): the database itself guarantees "each user once".
CREATE TABLE IF NOT EXISTS coupon_redemptions (
  id SERIAL PRIMARY KEY,
  coupon_id INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  context VARCHAR(30) NOT NULL,           -- recharge | consultation | scheduled_session
  reference_id VARCHAR(100),
  discount_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (coupon_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_user ON coupon_redemptions (user_id);

-- Recharge: one coupon per order; its bonus is kept apart from the amount-based offer bonus
ALTER TABLE wallet_orders ADD COLUMN IF NOT EXISTS coupon_id INTEGER REFERENCES coupons(id) ON DELETE SET NULL;
ALTER TABLE wallet_orders ADD COLUMN IF NOT EXISTS coupon_bonus DECIMAL(10,2) NOT NULL DEFAULT 0;

-- Call/chat: one coupon per consultation
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS coupon_id INTEGER REFERENCES coupons(id) ON DELETE SET NULL;
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS coupon_discount DECIMAL(10,2) NOT NULL DEFAULT 0;

-- ── Advance (scheduled) consultations ──────────────────────────────────────
-- Fixed price per type + duration, set in the admin panel.
CREATE TABLE IF NOT EXISTS session_prices (
  id SERIAL PRIMARY KEY,
  type VARCHAR(20) NOT NULL CHECK (type IN ('chat', 'voice', 'video')),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 240),
  price DECIMAL(10,2) NOT NULL CHECK (price > 0),
  professional_share_percent INTEGER NOT NULL DEFAULT 80 CHECK (professional_share_percent BETWEEN 0 AND 100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_session_prices_active ON session_prices (type, duration_minutes) WHERE is_active;
INSERT INTO session_prices (type, duration_minutes, price, sort_order)
SELECT v.type, v.d, v.p, v.s FROM (VALUES
  ('chat', 15, 199, 1), ('chat', 30, 349, 2), ('chat', 60, 599, 3),
  ('voice', 15, 249, 4), ('voice', 30, 449, 5), ('voice', 60, 799, 6),
  ('video', 15, 299, 7), ('video', 30, 549, 8), ('video', 60, 999, 9)
) AS v(type, d, p, s)
WHERE NOT EXISTS (SELECT 1 FROM session_prices);

-- status: open (paid, waiting for a professional) → assigned (a professional applied)
--         → in_progress → completed;  or cancelled / expired (nobody applied) / missed
CREATE TABLE IF NOT EXISTS scheduled_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  booking_no VARCHAR(20) UNIQUE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(20) NOT NULL CHECK (type IN ('chat', 'voice', 'video')),
  duration_minutes INTEGER NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  language VARCHAR(40),
  topic VARCHAR(60),
  notes TEXT,
  price DECIMAL(10,2) NOT NULL,
  coupon_id INTEGER REFERENCES coupons(id) ON DELETE SET NULL,
  discount DECIMAL(10,2) NOT NULL DEFAULT 0,
  amount_paid DECIMAL(10,2) NOT NULL,
  professional_share_percent INTEGER NOT NULL DEFAULT 80,
  status VARCHAR(20) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'assigned', 'in_progress', 'completed', 'cancelled', 'expired', 'missed')),
  professional_id UUID REFERENCES professionals(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ,
  consultation_id UUID REFERENCES consultations(id) ON DELETE SET NULL,
  professional_earning DECIMAL(10,2) NOT NULL DEFAULT 0,
  used_seconds INTEGER NOT NULL DEFAULT 0,  -- the session can be rejoined until all minutes are used
  reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMPTZ,
  cancelled_by VARCHAR(20),
  cancel_reason TEXT,
  refunded_amount DECIMAL(10,2) NOT NULL DEFAULT 0,
  refunded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sched_status_time ON scheduled_sessions (status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_sched_user ON scheduled_sessions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sched_pro ON scheduled_sessions (professional_id, scheduled_at);

-- Status timeline shown to the user, the professional and the admin
CREATE TABLE IF NOT EXISTS scheduled_session_events (
  id SERIAL PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES scheduled_sessions(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL,
  actor_type VARCHAR(20) NOT NULL,         -- user | professional | admin | system
  actor_id VARCHAR(100),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_sched_events ON scheduled_session_events (session_id, created_at);

ALTER TABLE consultations ADD COLUMN IF NOT EXISTS scheduled_session_id UUID REFERENCES scheduled_sessions(id) ON DELETE SET NULL;
