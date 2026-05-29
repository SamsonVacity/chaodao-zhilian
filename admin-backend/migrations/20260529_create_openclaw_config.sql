-- 迁移：创建 openclaw_config 表并插入 Gateway Token
-- 日期：2026-05-29
-- 数据库：PostgreSQL

CREATE TABLE IF NOT EXISTS openclaw_config (
  id SERIAL PRIMARY KEY,
  key VARCHAR(100) UNIQUE NOT NULL,
  value TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO openclaw_config (key, value)
VALUES ('gateway_token', '8dc711a45c176a86a88b3a9fbe4f12b7e862973cfdafee43')
ON CONFLICT (key) DO NOTHING;
