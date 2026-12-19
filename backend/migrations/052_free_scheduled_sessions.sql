-- An advance session booked directly with a professional who offers that
-- kind of session for free: price 0, nothing debited, nothing to refund.
ALTER TABLE scheduled_sessions ADD COLUMN IF NOT EXISTS is_free BOOLEAN NOT NULL DEFAULT FALSE;
