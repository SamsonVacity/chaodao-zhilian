-- 迁移：创建 system_config 表并插入 OpenClaw Gateway Token
-- 日期：2026-05-29
-- 数据库：admin-backend (PostgreSQL)

CREATE TABLE IF NOT EXISTS system_config (
  key VARCHAR(100) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMP DEFAULT NOW()
);

INSERT INTO system_config (key, value)
VALUES ('openclaw_token', '8dc711a45c176a86a88b3a9fbe4f12b7e862973cfdafee43')
ON CONFLICT (key) DO NOTHING;
