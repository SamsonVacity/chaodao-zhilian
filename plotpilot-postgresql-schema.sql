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

-- 检查点表（长篇写作的快照保存/恢复）
CREATE TABLE IF NOT EXISTS plot_checkpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    snapshot_data JSONB NOT NULL DEFAULT '{}',
    chapter_index INTEGER NOT NULL DEFAULT 0,
    word_count INTEGER NOT NULL DEFAULT 0,
    tags TEXT[] DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    restored_at TIMESTAMP WITH TIME ZONE
);

-- 快照详情表（每次保存的原子快照）
CREATE TABLE IF NOT EXISTS plot_snapshots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    checkpoint_id UUID NOT NULL REFERENCES plot_checkpoints(id) ON DELETE CASCADE,
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    snapshot_type VARCHAR(50) NOT NULL DEFAULT 'manual',
    summary TEXT,
    content_snapshot TEXT,
    bible_snapshot JSONB,
    planning_snapshot JSONB,
    character_states JSONB,
    stats JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 道具表（道具生命周期管理）
CREATE TABLE IF NOT EXISTS plot_props (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    prop_type VARCHAR(50) NOT NULL DEFAULT 'object',
    description TEXT,
    significance TEXT,
    owner_character_id UUID REFERENCES plot_characters(id) ON DELETE SET NULL,
    current_location_id UUID REFERENCES plot_locations(id) ON DELETE SET NULL,
    status VARCHAR(50) DEFAULT 'available',
    first_appearance_chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    properties JSONB DEFAULT '{}',
    history JSONB DEFAULT '[]',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 道具事件表
CREATE TABLE IF NOT EXISTS plot_prop_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    prop_id UUID NOT NULL REFERENCES plot_props(id) ON DELETE CASCADE,
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    event_type VARCHAR(50) NOT NULL,
    description TEXT,
    from_character_id UUID REFERENCES plot_characters(id) ON DELETE SET NULL,
    to_character_id UUID REFERENCES plot_characters(id) ON DELETE SET NULL,
    from_location_id UUID REFERENCES plot_locations(id) ON DELETE SET NULL,
    to_location_id UUID REFERENCES plot_locations(id) ON DELETE SET NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 世界线演化表
CREATE TABLE IF NOT EXISTS plot_evolutions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    branch_type VARCHAR(50) NOT NULL DEFAULT 'timeline',
    parent_branch_id UUID REFERENCES plot_evolutions(id) ON DELETE SET NULL,
    root_branch_id UUID REFERENCES plot_evolutions(id) ON DELETE SET NULL,
    is_active BOOLEAN DEFAULT false,
    divergence_point TEXT,
    branch_snapshot JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 演化节点表
CREATE TABLE IF NOT EXISTS plot_evolution_nodes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    evolution_id UUID NOT NULL REFERENCES plot_evolutions(id) ON DELETE CASCADE,
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    node_type VARCHAR(50) NOT NULL DEFAULT 'event',
    title VARCHAR(255) NOT NULL,
    description TEXT,
    changes JSONB DEFAULT '{}',
    parent_node_id UUID REFERENCES plot_evolution_nodes(id) ON DELETE SET NULL,
    order_index INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 长期记忆表
CREATE TABLE IF NOT EXISTS plot_memories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    memory_type VARCHAR(50) NOT NULL DEFAULT 'event',
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    embedding_id VARCHAR(255),
    importance INTEGER DEFAULT 0,
    tags TEXT[] DEFAULT '{}',
    source_chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    related_character_ids UUID[] DEFAULT '{}',
    related_location_ids UUID[] DEFAULT '{}',
    related_prop_ids UUID[] DEFAULT '{}',
    is_recalled BOOLEAN DEFAULT false,
    recall_count INTEGER DEFAULT 0,
    last_recalled_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 索引
CREATE INDEX IF NOT EXISTS idx_plot_vector_indices_novel ON plot_vector_indices(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_indices_user ON plot_vector_indices(user_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_documents_index ON plot_vector_documents(index_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_documents_user ON plot_vector_documents(user_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_documents_status ON plot_vector_documents(status);
CREATE INDEX IF NOT EXISTS idx_plot_vector_search_logs_index ON plot_vector_search_logs(index_id);
CREATE INDEX IF NOT EXISTS idx_plot_vector_search_logs_user ON plot_vector_search_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_plot_checkpoints_novel ON plot_checkpoints(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_checkpoints_created ON plot_checkpoints(created_at);
CREATE INDEX IF NOT EXISTS idx_plot_snapshots_checkpoint ON plot_snapshots(checkpoint_id);
CREATE INDEX IF NOT EXISTS idx_plot_snapshots_novel ON plot_snapshots(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_snapshots_type ON plot_snapshots(snapshot_type);
CREATE INDEX IF NOT EXISTS idx_plot_props_novel ON plot_props(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_props_status ON plot_props(status);
CREATE INDEX IF NOT EXISTS idx_plot_prop_events_prop ON plot_prop_events(prop_id);
CREATE INDEX IF NOT EXISTS idx_plot_prop_events_novel ON plot_prop_events(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_evolutions_novel ON plot_evolutions(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_evolutions_active ON plot_evolutions(is_active);
CREATE INDEX IF NOT EXISTS idx_plot_evolution_nodes_evolution ON plot_evolution_nodes(evolution_id);
CREATE INDEX IF NOT EXISTS idx_plot_memories_novel ON plot_memories(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_memories_type ON plot_memories(memory_type);
CREATE INDEX IF NOT EXISTS idx_plot_memories_importance ON plot_memories(importance DESC);

-- Onboarding Stage (新书向导阶段)
CREATE TABLE IF NOT EXISTS plot_onboarding_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    stage_key VARCHAR(100) NOT NULL,       -- concept, genre, world_setting, characters, plot_outline, chapter_one
    stage_name VARCHAR(255) NOT NULL,
    stage_order INTEGER NOT NULL,
    is_completed BOOLEAN DEFAULT false,
    is_skipped BOOLEAN DEFAULT false,
    input_data JSONB DEFAULT '{}',         -- 用户输入数据
    output_data JSONB DEFAULT '{}',        -- AI生成数据
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Codex (叙事法典) - 写作规范/风格指南
CREATE TABLE IF NOT EXISTS plot_codex_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    entry_type VARCHAR(50) NOT NULL,       -- rule, convention, style_guide, trope, cliche_warning, best_practice
    title VARCHAR(255) NOT NULL,
    content TEXT NOT NULL,
    category VARCHAR(100),                 -- 分类
    tags TEXT[] DEFAULT '{}',
    priority INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    source VARCHAR(100),                   -- manual, ai_generated, imported
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Manuscript Index (手稿索引)
CREATE TABLE IF NOT EXISTS plot_manuscript_index (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE CASCADE,
    entry_type VARCHAR(50) NOT NULL,       -- character_mention, location_mention, prop_mention, event, quote, theme, emotion
    entity_type VARCHAR(50),               -- character, location, prop, concept
    entity_id UUID,                        -- 引用外部实体ID
    entity_name VARCHAR(255) NOT NULL,
    content_snippet TEXT,                  -- 引用文本片段
    position_start INTEGER,                -- 在章节中的字符位置
    position_end INTEGER,
    metadata JSONB DEFAULT '{}',
    embedding_id VARCHAR(255),             -- 向量ID
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Narrative Analysis (叙事分析)
CREATE TABLE IF NOT EXISTS plot_narrative_analyses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE CASCADE,
    analysis_type VARCHAR(50) NOT NULL,    -- pacing, emotion_arc, tension_curve, dialogue_ratio, pov_analysis, theme_tracking
    analysis_data JSONB NOT NULL DEFAULT '{}',
    score DECIMAL(5,2),
    summary TEXT,
    suggestions TEXT[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Narrative Beat (叙事节拍)
CREATE TABLE IF NOT EXISTS plot_narrative_beats (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE CASCADE,
    beat_type VARCHAR(50) NOT NULL,        -- hook, setup, conflict, rising_action, climax, resolution, cliffhanger, revelation, character_moment
    title VARCHAR(255) NOT NULL,
    description TEXT,
    order_index INTEGER NOT NULL DEFAULT 0,
    emotional_tone VARCHAR(50),            -- tense, joyful, sad, mysterious, exciting, calm, dark
    intensity INTEGER DEFAULT 5,           -- 1-10
    characters_involved UUID[] DEFAULT '{}',
    is_generated BOOLEAN DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Onboarding / Codex / Manuscript / Narrative 索引
CREATE INDEX IF NOT EXISTS idx_plot_onboarding_stages_novel ON plot_onboarding_stages(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_onboarding_stages_key ON plot_onboarding_stages(novel_id, stage_key);
CREATE INDEX IF NOT EXISTS idx_plot_codex_entries_novel ON plot_codex_entries(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_codex_entries_type ON plot_codex_entries(entry_type);
CREATE INDEX IF NOT EXISTS idx_plot_codex_entries_active ON plot_codex_entries(is_active);
CREATE INDEX IF NOT EXISTS idx_plot_manuscript_index_novel ON plot_manuscript_index(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_manuscript_index_chapter ON plot_manuscript_index(chapter_id);
CREATE INDEX IF NOT EXISTS idx_plot_manuscript_index_type ON plot_manuscript_index(entry_type);
CREATE INDEX IF NOT EXISTS idx_plot_manuscript_index_entity ON plot_manuscript_index(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_plot_narrative_analyses_novel ON plot_narrative_analyses(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_narrative_analyses_chapter ON plot_narrative_analyses(chapter_id);
CREATE INDEX IF NOT EXISTS idx_plot_narrative_beats_novel ON plot_narrative_beats(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_narrative_beats_chapter ON plot_narrative_beats(chapter_id);
CREATE INDEX IF NOT EXISTS idx_plot_narrative_beats_order ON plot_narrative_beats(chapter_id, order_index);

-- ============================================================================
-- Workflows & Governance (工作流 + 叙事治理)
-- ============================================================================

-- Workflow (自动工作流) - 写作工作流定义
CREATE TABLE IF NOT EXISTS plot_workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    workflow_type VARCHAR(50) NOT NULL DEFAULT 'chapter',
    steps JSONB NOT NULL DEFAULT '[]',
    triggers JSONB DEFAULT '{}',
    is_active BOOLEAN DEFAULT true,
    config JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Workflow Run (工作流运行实例)
CREATE TABLE IF NOT EXISTS plot_workflow_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES plot_workflows(id) ON DELETE CASCADE,
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'pending',
    current_step_index INTEGER DEFAULT 0,
    step_results JSONB DEFAULT '[]',
    outputs JSONB DEFAULT '{}',
    error_message TEXT,
    started_at TIMESTAMP WITH TIME ZONE,
    completed_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Governance Rule (叙事治理规则)
CREATE TABLE IF NOT EXISTS plot_governance_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    rule_type VARCHAR(50) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    rule_definition JSONB NOT NULL,
    severity VARCHAR(20) DEFAULT 'warning',
    is_active BOOLEAN DEFAULT true,
    priority INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Governance Check (治理检查结果)
CREATE TABLE IF NOT EXISTS plot_governance_checks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    rule_id UUID REFERENCES plot_governance_rules(id) ON DELETE SET NULL,
    check_type VARCHAR(50) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    score DECIMAL(5,2),
    details JSONB DEFAULT '{}',
    suggestions TEXT[],
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Chapter Budget (章节预算)
CREATE TABLE IF NOT EXISTS plot_chapter_budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    novel_id UUID NOT NULL REFERENCES plot_novels(id) ON DELETE CASCADE,
    chapter_id UUID REFERENCES plot_chapters(id) ON DELETE SET NULL,
    target_word_count INTEGER NOT NULL DEFAULT 3000,
    min_word_count INTEGER DEFAULT 2000,
    max_word_count INTEGER DEFAULT 5000,
    pacing_target VARCHAR(50),
    beat_allocation JSONB DEFAULT '{}',
    style_guidelines JSONB DEFAULT '{}',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Workflows & Governance 索引
CREATE INDEX IF NOT EXISTS idx_plot_workflows_novel ON plot_workflows(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_workflows_type ON plot_workflows(workflow_type);
CREATE INDEX IF NOT EXISTS idx_plot_workflow_runs_workflow ON plot_workflow_runs(workflow_id);
CREATE INDEX IF NOT EXISTS idx_plot_workflow_runs_novel ON plot_workflow_runs(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_workflow_runs_status ON plot_workflow_runs(status);
CREATE INDEX IF NOT EXISTS idx_plot_governance_rules_novel ON plot_governance_rules(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_governance_rules_type ON plot_governance_rules(rule_type);
CREATE INDEX IF NOT EXISTS idx_plot_governance_rules_active ON plot_governance_rules(is_active);
CREATE INDEX IF NOT EXISTS idx_plot_governance_checks_novel ON plot_governance_checks(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_governance_checks_chapter ON plot_governance_checks(chapter_id);
CREATE INDEX IF NOT EXISTS idx_plot_governance_checks_rule ON plot_governance_checks(rule_id);
CREATE INDEX IF NOT EXISTS idx_plot_chapter_budgets_novel ON plot_chapter_budgets(novel_id);
CREATE INDEX IF NOT EXISTS idx_plot_chapter_budgets_chapter ON plot_chapter_budgets(chapter_id);
