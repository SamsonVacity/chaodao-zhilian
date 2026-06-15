-- 自定义模型表
-- 执行方式: psql -U superlink -d cdzl_models -f create-custom-models.sql

CREATE TABLE IF NOT EXISTS custom_models (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  provider VARCHAR(50) NOT NULL,
  type VARCHAR(20) DEFAULT 'chat',
  "inputPrice" DECIMAL(10,4) DEFAULT 0,
  "outputPrice" DECIMAL(10,4) DEFAULT 0,
  "contextWindow" INTEGER DEFAULT 0,
  "maxOutput" INTEGER DEFAULT 0,
  "supportFunction" BOOLEAN DEFAULT FALSE,
  "supportStream" BOOLEAN DEFAULT TRUE,
  description TEXT,
  status INTEGER DEFAULT 1,
  "isCustom" BOOLEAN DEFAULT TRUE,
  "sortOrder" INTEGER DEFAULT 0,
  remark TEXT,
  "createdAt" TIMESTAMP DEFAULT NOW(),
  "updatedAt" TIMESTAMP DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_custom_models_name ON custom_models(name);
CREATE INDEX IF NOT EXISTS idx_custom_models_provider ON custom_models(provider);
CREATE INDEX IF NOT EXISTS idx_custom_models_status ON custom_models(status);

-- 验证
SELECT table_name FROM information_schema.tables WHERE table_name = 'custom_models';
