-- Demo presence: a professional marked always_online stays listed as online
-- across server restarts and app disconnects (set from the backend / admin).
-- Banning or putting them on hold still takes them offline.
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS always_online BOOLEAN NOT NULL DEFAULT FALSE;
