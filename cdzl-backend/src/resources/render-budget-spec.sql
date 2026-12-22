-- Upgrade for databases created before the metering columns existed.
-- The base script already includes them; this keeps existing installs in step.
ALTER TABLE resource_render_requests ADD COLUMN IF NOT EXISTS spec varchar(64);
ALTER TABLE resource_render_requests ADD COLUMN IF NOT EXISTS duration_seconds integer;
