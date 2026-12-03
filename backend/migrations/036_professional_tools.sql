-- Professional tools: welcome message, saved saved_replies, sound preferences,
-- and why/by whom each consultation ended (for the performance dashboard).

ALTER TABLE professionals ADD COLUMN IF NOT EXISTS welcome_message TEXT;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS welcome_enabled BOOLEAN NOT NULL DEFAULT FALSE;
-- {"chat_request":{"sound":"bell","vibrate":true},"call_request":{...},"message":{...}}
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS professional_saved_replies (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  professional_id UUID NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  title         VARCHAR(80) NOT NULL,
  body          TEXT NOT NULL,
  sort_order    INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMP DEFAULT NOW(),
  updated_at    TIMESTAMP DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_professional_saved_replies ON professional_saved_replies(professional_id, sort_order);

-- end_reason: declined | cancelled | superseded | blocked | ended | inactivity |
--             insufficient_balance | professional_disconnected | user_disconnected | missed
-- ended_by:   user | professional | system
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS end_reason VARCHAR(40);
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS ended_by VARCHAR(20);
CREATE INDEX IF NOT EXISTS idx_consultations_pro_created ON consultations(professional_id, created_at DESC);
