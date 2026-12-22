-- Upgrade for databases created before the spec column existed.
-- The base script already includes it; this keeps existing installs in step.
ALTER TABLE resource_model_usage ADD COLUMN IF NOT EXISTS spec varchar(64);
