-- Weekly availability timings set by the professional, shown to users.
-- {"0":[["14:00","16:00"]],"1":[["16:00","21:00"]]}  (0 = Sunday … 6 = Saturday, IST)
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS weekly_schedule JSONB NOT NULL DEFAULT '{}'::jsonb;
