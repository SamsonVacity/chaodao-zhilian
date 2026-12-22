CREATE TABLE resource_budgets (
  owner_id uuid NOT NULL,
  resource text NOT NULL CHECK (resource IN ('meme_generation','drama_video','storage_bytes')),
  capacity bigint NOT NULL CHECK (capacity >= 0),
  period text NOT NULL DEFAULT 'lifetime' CHECK (period='lifetime' OR
    (resource <> 'storage_bytes' AND period IN ('daily','monthly'))),
  PRIMARY KEY(owner_id,resource)
);
CREATE TABLE resource_events (
  seq bigserial PRIMARY KEY,
  owner_id uuid NOT NULL,
  resource text NOT NULL,
  operation_id text NOT NULL CHECK (length(btrim(operation_id)) > 0),
  reference_operation text,
  state text NOT NULL CHECK (state IN ('reserved','settled','released')),
  units bigint NOT NULL CHECK (units >= 0),
  delta bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(owner_id,resource) REFERENCES resource_budgets(owner_id,resource),
  UNIQUE(owner_id,resource,operation_id,state)
);
CREATE UNIQUE INDEX resource_single_terminal ON resource_events(owner_id,resource,operation_id) WHERE state <> 'reserved';
