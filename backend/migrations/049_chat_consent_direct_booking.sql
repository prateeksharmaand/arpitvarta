-- Consent the client gives on the chat screen before a new chat is requested.
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS user_consent_at TIMESTAMPTZ;
ALTER TABLE consultations ADD COLUMN IF NOT EXISTS user_consent_text TEXT;

-- An advance session booked with a chosen professional (e.g. from an offline
-- professional's profile). It is assigned to them straight away; if they
-- withdraw it goes back to the open pool like any other session.
ALTER TABLE scheduled_sessions ADD COLUMN IF NOT EXISTS requested_professional_id UUID REFERENCES professionals(id) ON DELETE SET NULL;
