-- Apply after ledger.sql, before enabling the budget administration page.
ALTER TABLE resource_budgets ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS resource_budget_changes (
  owner_id uuid NOT NULL,
  resource text NOT NULL,
  revision bigint NOT NULL,
  actor_id uuid NOT NULL,
  previous_capacity bigint,
  capacity bigint NOT NULL CHECK (capacity >= 0),
  reason varchar(200) NOT NULL CHECK (length(trim(reason)) > 0),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (owner_id,resource,revision)
);
CREATE INDEX IF NOT EXISTS resource_changes_owner_time ON resource_budget_changes(owner_id,changed_at DESC);
ALTER TABLE resource_budget_changes ADD COLUMN IF NOT EXISTS previous_period text,
  ADD COLUMN IF NOT EXISTS period text NOT NULL DEFAULT 'lifetime';
