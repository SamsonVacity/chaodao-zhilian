-- 令牌 RPM/TPM 限制字段
-- 执行方式: psql -U superlink -d cdzl_models -f add-rpm-tpm.sql

ALTER TABLE tokens ADD COLUMN IF NOT EXISTS "rpmLimit" INTEGER DEFAULT 0;
ALTER TABLE tokens ADD COLUMN IF NOT EXISTS "tpmLimit" INTEGER DEFAULT 0;

-- 验证
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'tokens' AND column_name IN ('rpmLimit', 'tpmLimit');
