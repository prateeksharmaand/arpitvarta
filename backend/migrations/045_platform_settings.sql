-- Platform-wide switches the admin panel can change without a deploy.
CREATE TABLE IF NOT EXISTS platform_settings (
  key         VARCHAR(80) PRIMARY KEY,
  value       JSONB NOT NULL,
  updated_at  TIMESTAMP DEFAULT NOW(),
  updated_by  VARCHAR(255)
);

-- Video consultations start switched off; turn them on from Admin → Settings.
INSERT INTO platform_settings (key, value) VALUES ('video_call_enabled', 'false'::jsonb)
ON CONFLICT (key) DO NOTHING;
