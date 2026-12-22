-- Upgrade existing P4 tables before deploying period-aware readers and writers.
ALTER TABLE resource_budgets ADD COLUMN IF NOT EXISTS period text NOT NULL DEFAULT 'lifetime'
  CHECK (period='lifetime' OR (resource <> 'storage_bytes' AND period IN ('daily','monthly')));
