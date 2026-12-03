-- Online time tracking for the performance scorecard ("Online time hrs/day").
-- One row per stretch a professional was online; ended_at is NULL while online.
CREATE TABLE IF NOT EXISTS professional_online_sessions (
  id            BIGSERIAL PRIMARY KEY,
  professional_id UUID NOT NULL REFERENCES professionals(id) ON DELETE CASCADE,
  started_at    TIMESTAMP NOT NULL DEFAULT NOW(),
  ended_at      TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_online_sessions_pro ON professional_online_sessions(professional_id, started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS uq_online_sessions_open ON professional_online_sessions(professional_id) WHERE ended_at IS NULL;
