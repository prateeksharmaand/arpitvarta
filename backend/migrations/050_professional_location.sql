-- "Nearby" (Practo-style): where a professional's office is. Users find
-- professionals close to them; consultations themselves stay online.
-- Coordinates are never returned to users — only the distance and the address.
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS office_address TEXT;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS locality VARCHAR(120);
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION;
ALTER TABLE professionals ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;
ALTER TABLE professionals DROP CONSTRAINT IF EXISTS professionals_lat_lng_check;
ALTER TABLE professionals ADD CONSTRAINT professionals_lat_lng_check CHECK (
  (latitude IS NULL AND longitude IS NULL)
  OR (latitude BETWEEN -90 AND 90 AND longitude BETWEEN -180 AND 180)
);
CREATE INDEX IF NOT EXISTS idx_professionals_location ON professionals (latitude, longitude) WHERE latitude IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_professionals_city_locality ON professionals (lower(city), lower(locality));
