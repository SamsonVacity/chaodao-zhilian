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
