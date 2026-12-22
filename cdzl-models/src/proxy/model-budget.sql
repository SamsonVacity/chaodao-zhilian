-- Gateway database only. Budget rows are created by the admin API, never by migration.
-- Both capacities are nullable: NULL means "no limit for this unit".
CREATE TABLE resource_model_budgets (
  owner_id uuid PRIMARY KEY,
  period text NOT NULL DEFAULT 'lifetime' CHECK (period IN ('lifetime','daily','monthly')),
  token_capacity bigint CHECK (token_capacity IS NULL OR token_capacity >= 0),
  image_capacity bigint CHECK (image_capacity IS NULL OR image_capacity >= 0),
  revision bigint NOT NULL DEFAULT 1,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX resource_model_budgets_period ON resource_model_budgets(period);

-- Append-only change history: which admin changed which budget, and to what.
CREATE TABLE resource_model_budget_changes (
  owner_id uuid NOT NULL,
  revision bigint NOT NULL,
  actor_id uuid NOT NULL,
  previous_period text,
  previous_token_capacity bigint,
  previous_image_capacity bigint,
  period text NOT NULL CHECK (period IN ('lifetime','daily','monthly')),
  token_capacity bigint CHECK (token_capacity IS NULL OR token_capacity >= 0),
  image_capacity bigint CHECK (image_capacity IS NULL OR image_capacity >= 0),
  reason varchar(200) NOT NULL CHECK (length(btrim(reason)) > 0),
  changed_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (owner_id, revision)
);
CREATE INDEX resource_model_budget_changes_owner_time ON resource_model_budget_changes(owner_id, changed_at DESC);
