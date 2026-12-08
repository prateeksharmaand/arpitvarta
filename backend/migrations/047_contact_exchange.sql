-- In chat a professional may ask the client for their phone number / email,
-- and the client may answer through a dedicated card. These are the only
-- messages allowed to carry contact details; ordinary messages stay filtered.
-- content holds JSON:
--   contact_request: {"rid": "<uuid>", "fields": ["phone","email"]}
--   contact_share:   {"rid": "<uuid>", "phone": "...", "email": "..."}  or  {"rid": "<uuid>", "declined": true}
ALTER TABLE consultation_messages DROP CONSTRAINT IF EXISTS consultation_messages_message_type_check;
ALTER TABLE consultation_messages ADD CONSTRAINT consultation_messages_message_type_check
  CHECK (message_type IN ('text', 'image', 'audio', 'system', 'e2e', 'contact_request', 'contact_share'));

CREATE INDEX IF NOT EXISTS idx_consultation_messages_contact
  ON consultation_messages (consultation_id, message_type)
  WHERE message_type IN ('contact_request', 'contact_share');
