-- 渠道健康检查历史表
-- 执行方式: psql -U superlink -d cdzl_models -f create-channel-health.sql

CREATE TABLE IF NOT EXISTS channel_health_logs (
  id SERIAL PRIMARY KEY,
  "channelId" INTEGER NOT NULL,
  "channelName" VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL,
  "responseTime" INTEGER,
  success BOOLEAN,
  "errorMessage" TEXT,
  "checkType" VARCHAR(20) DEFAULT 'manual',
  "checkedAt" TIMESTAMP DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_channel_health_channel_id ON channel_health_logs("channelId");
CREATE INDEX IF NOT EXISTS idx_channel_health_checked_at ON channel_health_logs("checkedAt");
CREATE INDEX IF NOT EXISTS idx_channel_health_status ON channel_health_logs(status);

-- 验证
SELECT table_name FROM information_schema.tables WHERE table_name = 'channel_health_logs';
