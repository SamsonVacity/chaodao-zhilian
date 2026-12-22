CREATE TABLE resource_render_requests (
  owner_id uuid NOT NULL,
  operation_id uuid NOT NULL,
  project_id text NOT NULL,
  episode text NOT NULL,
  task_id text,
  phase text NOT NULL CHECK (phase IN ('submitting','acknowledged','unconfirmed','settled','released')),
  -- 提交时的生成规格（画幅比例与单集时长），用于按规格核算视频用量
  spec varchar(64),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(owner_id,operation_id),
  UNIQUE(owner_id,task_id)
);
CREATE UNIQUE INDEX resource_one_pending_render ON resource_render_requests(owner_id,project_id,episode)
  WHERE phase IN ('submitting','acknowledged','unconfirmed');
