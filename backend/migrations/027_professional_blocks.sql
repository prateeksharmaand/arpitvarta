-- A professional can block a user; blocked users cannot reach that professional by any channel
CREATE TABLE IF NOT EXISTS professional_blocked_users (
  id BIGSERIAL PRIMARY KEY,
  professional_id UUID NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  UNIQUE (professional_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_pro_blocks_user ON professional_blocked_users(user_id);
