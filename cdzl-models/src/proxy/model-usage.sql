-- Gateway database only. Do not store prompts, model responses or token values.
CREATE TABLE resource_model_usage (
  event_id uuid PRIMARY KEY,
  owner_id uuid NOT NULL,
  app text NOT NULL DEFAULT 'unknown',
  context_tag varchar(120),
  task_ref varchar(100),
  model text NOT NULL,
  kind text NOT NULL,
  success boolean NOT NULL,
  unit text NOT NULL CHECK (unit IN ('tokens','images')),
  quantity bigint CHECK (quantity >= 0),
  source text NOT NULL CHECK (source IN ('reported','estimated','unknown')),
  rated_cost numeric CHECK (rated_cost >= 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((quantity IS NULL) = (source = 'unknown'))
);
CREATE INDEX resource_model_owner_time ON resource_model_usage(owner_id,created_at DESC);
