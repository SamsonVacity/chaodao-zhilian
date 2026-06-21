-- ============================================================================
-- PlotPilot PostgreSQL Schema
-- 数据库: superlink
-- 用途: 初始化 PlotPilot 所有数据表
-- ============================================================================

-- 向量索引表
CREATE TABLE IF NOT EXISTS plot_vector_indices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    name VARCHAR(500) NOT NULL,
    source_type VARCHAR(50) NOT NULL DEFAULT 'chapter',
    engine VARCHAR(50) NOT NULL DEFAULT 'faiss',
    dimensions INTEGER NOT NULL DEFAULT 512,
    model VARCHAR(500) NOT NULL DEFAULT 'BAAI/bge-small-zh-v1.5',
    document_count INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 向量文档表
CREATE TABLE IF NOT EXISTS plot_vector_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    index_id UUID NOT NULL REFERENCES plot_vector_indices(id) ON DELETE CASCADE,
    chapter_id UUID,
    title VARCHAR(500),
    content TEXT NOT NULL,
    metadata_json TEXT,
    chunk_index INTEGER NOT NULL DEFAULT 0,
    token_count INTEGER NOT NULL DEFAULT 0,
    vector_id VARCHAR(255),
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 向量搜索日志表
CREATE TABLE IF NOT EXISTS plot_vector_search_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    index_id UUID NOT NULL REFERENCES plot_vector_indices(id) ON DELETE CASCADE,
    query TEXT NOT NULL,
    top_k INTEGER NOT NULL DEFAULT 5,
    result_ids TEXT,
    max_score REAL NOT NULL DEFAULT 0,
    duration_ms INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_plot_vector_indices_novel ON plot_vector_indices(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_indices_user ON plot_vector_indices(user_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_documents_index ON plot_vector_documents(index_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_documents_user ON plot_vector_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_documents_status ON plot_vector_documents(status);
CREATE INDEX IF NOT EXISTS idx_plot_vector_search_logs_index ON plot_vector_search_logs(index_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_search_logs_user ON plot_vector_search_logs(user_id);
