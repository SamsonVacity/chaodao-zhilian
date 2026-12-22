-- Account recovery: one-time tokens plus the synthetic mail channel.
-- Tokens are stored as sha256 hashes so a leaked table cannot be replayed.
-- No foreign key to users: like the resource tables this must run on a fresh
-- database before entity synchronization.
CREATE TABLE auth_tokens (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL,
  purpose varchar(16) NOT NULL CHECK (purpose IN ('password_reset','email_verify')),
  token_hash varchar(64) NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  email varchar(255),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX auth_tokens_user ON auth_tokens(user_id, purpose, created_at DESC);

-- Synthetic mail channel: every message is written here instead of being sent.
-- This service never reads SMTP credentials and never opens an outbound connection.
CREATE TABLE mail_outbox (
  id uuid PRIMARY KEY,
  recipient varchar(255) NOT NULL,
  subject varchar(200) NOT NULL,
  body text NOT NULL,
  purpose varchar(32) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX mail_outbox_recipient ON mail_outbox(recipient, created_at DESC);
