CREATE TABLE resource_render_requests (
  owner_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  project_id text NOT NULL,
  episode text NOT NULL,
  task_id text,
  phase text NOT NULL CHECK (phase IN ('submitting','acknowledged','unconfirmed','settled','released')),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(owner_id,operation_id),
  UNIQUE(owner_id,task_id)
);
CREATE UNIQUE INDEX resource_one_pending_render ON resource_render_requests(owner_id,project_id,episode)
  WHERE phase IN ('submitting','acknowledged','unconfirmed');
