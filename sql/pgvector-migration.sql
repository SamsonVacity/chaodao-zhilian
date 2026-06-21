-- ============================================================================
-- pgvector Extension Migration
-- 用途: 启用 pgvector 扩展以支持向量存储与语义搜索
-- 需要超级用户权限执行
-- ============================================================================

-- 启用 pgvector 扩展
CREATE EXTENSION IF NOT EXISTS vector;

-- 确认安装成功
SELECT extname, extversion FROM pg_extension WHERE extname = 'vector';
