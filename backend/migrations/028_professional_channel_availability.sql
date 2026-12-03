-- Separate on/off availability for chat, voice call and video call
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS is_chat_available BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS is_call_available BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS is_video_available BOOLEAN NOT NULL DEFAULT TRUE;

-- Presence is re-established by live sockets after every server start; nobody is
-- online until their app reconnects (fixes professionals stuck "online" forever).
UPDATE professionals SET is_online = FALSE WHERE is_online = TRUE;
