-- Free consultations: a professional (or the admin, per professional) can make
-- chat and/or calls free. A free session is never billed — no per-minute
-- charge and no ₹1 minimum. The consultation remembers it was free, so a later
-- change of the setting does not affect a session already running.
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS free_chat BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS free_calls BOOLEAN NOT NULL DEFAULT FALSE; -- voice and video
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS is_free BOOLEAN NOT NULL DEFAULT FALSE;
