-- Per-user UI preferences. No foreign key to users: like the resource tables,
-- this script must run on a fresh database before entity synchronization, and
-- preferences are soft data that must not block an account lifecycle change.
CREATE TABLE user_preferences (
  user_id uuid NOT NULL,
  key varchar(64) NOT NULL CHECK (key ~ '^[a-z0-9][a-z0-9_.-]{0,63}$'),
  value text NOT NULL CHECK (octet_length(value) <= 4096),
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX user_preferences_owner ON user_preferences(user_id, updated_at DESC);
