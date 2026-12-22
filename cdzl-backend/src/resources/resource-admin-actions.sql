CREATE TABLE resource_admin_actions (
  id bigserial PRIMARY KEY,
  actor_id uuid NOT NULL,
  owner_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('recover_storage','backfill_storage')),
  resource text NOT NULL CHECK (resource='storage_bytes'),
  operation_id text NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(action,owner_id,operation_id)
);
CREATE INDEX resource_admin_actions_owner_time ON resource_admin_actions(owner_id,created_at DESC);
