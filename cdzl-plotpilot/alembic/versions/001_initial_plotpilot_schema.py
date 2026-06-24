"""Initial PlotPilot PostgreSQL schema

从原版 SQLite schema.sql 转换而来，核心改动：
1. TIMESTAMP → TIMESTAMPTZ
2. datetime('now') → NOW()
3. novels 表新增 user_id → users(id) 外键（多用户隔离核心）
4. JSON 字段 → JSONB（支持索引）
5. TEXT PRIMARY KEY → 保持 TEXT（原版使用 UUID 字符串，兼容现有代码）
6. 启用 pgvector 扩展（向量元数据）

表结构对齐原版 schema.sql + connection.py 中的所有 migration 补丁字段。
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Monkey-patch: 兼容共享数据库，已存在的表/索引/约束自动跳过
    _original_create_table = op.create_table
    _original_create_index = op.create_index
    _original_create_unique = op.create_unique_constraint
    _bind = op.get_bind()

    def _table_exists(name):
        r = _bind.execute(
            sa.text("SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = :n)"),
            {"n": name},
        )
        return r.scalar()

    def _safe_create_table(name, *args, **kwargs):
        if not _table_exists(name):
            return _original_create_table(name, *args, **kwargs)

    def _safe_create_index(name, *args, **kwargs):
        r = _bind.execute(
            sa.text("SELECT EXISTS (SELECT FROM pg_indexes WHERE indexname = :n)"),
            {"n": name},
        )
        if not r.scalar():
            return _original_create_index(name, *args, **kwargs)

    def _safe_create_unique(name, *args, **kwargs):
        r = _bind.execute(
            sa.text("SELECT EXISTS (SELECT FROM pg_constraint WHERE conname = :n)"),
            {"n": name},
        )
        if not r.scalar():
            return _original_create_unique(name, *args, **kwargs)

    op.create_table = _safe_create_table
    op.create_index = _safe_create_index
    op.create_unique_constraint = _safe_create_unique

    # ============================================================
    # 前置：启用 pgvector 扩展（向量元数据依赖）
    # ============================================================
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    # ============================================================
    # 1. LLM 配置（管理员全局 + 用户覆盖，多用户改造新增）
    # ============================================================

    # LLM 系统级配置（管理员独有，单行表）
    op.create_table(
        "llm_config",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("writing_model", sa.String(255), nullable=False, server_default=""),
        sa.Column("system_model", sa.String(255), nullable=False, server_default=""),
        sa.Column("knowledge_model", sa.String(255), nullable=False, server_default=""),
        sa.Column("endpoint_mode", sa.String(20), nullable=False, server_default="unified"),
        sa.Column("config_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("id = 1", name="single_row_llm_config"),
    )

    # LLM 用户级覆盖（可选覆盖全局默认）
    op.create_table(
        "user_llm_config",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=False), nullable=False),
        sa.Column("writing_model", sa.String(255)),
        sa.Column("system_model", sa.String(255)),
        sa.Column("knowledge_model", sa.String(255)),
        sa.Column("temperature", sa.Float()),
        sa.Column("max_tokens", sa.Integer()),
        sa.Column("config_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_user_llm_config_user"),
    )

    # Embedding 配置（管理员独有，单行表，对齐原版 embedding_config 表）
    op.create_table(
        "embedding_config",
        sa.Column("id", sa.String(64), nullable=False, server_default="default"),
        sa.Column("mode", sa.String(20), nullable=False, server_default="local"),
        sa.Column("api_key", sa.String(500), nullable=False, server_default=""),
        sa.Column("base_url", sa.String(500), nullable=False, server_default=""),
        sa.Column("model", sa.String(255), nullable=False, server_default="text-embedding-3-small"),
        sa.Column("use_gpu", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("model_path", sa.String(500), nullable=False, server_default="BAAI/bge-small-zh-v1.5"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("mode IN ('local', 'openai')", name="ck_embedding_mode"),
    )

    # LLM 控制面板（对齐原版 llm_profiles + llm_config_meta）
    op.create_table(
        "llm_config_meta",
        sa.Column("key", sa.String(128), nullable=False),
        sa.Column("value", sa.Text(), nullable=False, server_default=""),
        sa.PrimaryKeyConstraint("key"),
    )

    op.create_table(
        "llm_profiles",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("name", sa.String(255), nullable=False, server_default=""),
        sa.Column("preset_key", sa.String(128), nullable=False, server_default="custom-openai-compatible"),
        sa.Column("protocol", sa.String(20), nullable=False, server_default="openai"),
        sa.Column("base_url", sa.Text(), nullable=False, server_default=""),
        sa.Column("api_key", sa.Text(), nullable=False, server_default=""),
        sa.Column("model", sa.String(255), nullable=False, server_default=""),
        sa.Column("temperature", sa.Float(), nullable=False, server_default="0.7"),
        sa.Column("max_tokens", sa.Integer(), nullable=False, server_default="120000"),
        sa.Column("timeout_seconds", sa.Integer(), nullable=False, server_default="300"),
        sa.Column("extra_headers", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("extra_query", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("extra_body", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("notes", sa.Text(), nullable=False, server_default=""),
        sa.Column("use_legacy_chat_completions", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("protocol IN ('openai', 'anthropic', 'gemini')", name="ck_llm_protocol"),
    )
    op.create_index("idx_llm_profiles_sort", "llm_profiles", ["sort_order"])

    # ============================================================
    # 2. 核心业务表（从原版 schema.sql 转换）
    # ============================================================

    # ---- 小说（★ 多用户隔离核心：新增 user_id 列）----
    op.create_table(
        "novels",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=False), nullable=True),  # ← 新增，多用户隔离
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("author", sa.Text(), server_default="未知作者"),
        sa.Column("target_chapters", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("premise", sa.Text(), server_default=""),
        sa.Column("autopilot_status", sa.Text(), server_default="stopped"),
        sa.Column("auto_approve_mode", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("current_stage", sa.Text(), server_default="planning"),
        sa.Column("current_act", sa.Integer(), server_default="0"),
        sa.Column("current_chapter_in_act", sa.Integer(), server_default="0"),
        sa.Column("max_auto_chapters", sa.Integer(), server_default="9999"),
        sa.Column("current_auto_chapters", sa.Integer(), server_default="0"),
        sa.Column("last_chapter_tension", sa.Integer(), server_default="0"),
        sa.Column("consecutive_error_count", sa.Integer(), server_default="0"),
        sa.Column("current_beat_index", sa.Integer(), server_default="0"),
        sa.Column("autopilot_run_epoch", sa.Integer(), server_default="0"),
        sa.Column("active_pipeline_step", sa.Text(), server_default=""),
        sa.Column("active_pipeline_run_id", sa.Text(), server_default=""),
        sa.Column("last_stable_stage", sa.Text(), server_default=""),
        sa.Column("beats_completed", sa.Integer(), server_default="0"),
        sa.Column("last_audit_chapter_number", sa.Integer()),
        sa.Column("last_audit_similarity", sa.Float()),
        sa.Column("last_audit_drift_alert", sa.Integer(), server_default="0"),
        sa.Column("last_audit_narrative_ok", sa.Integer(), server_default="1"),
        sa.Column("last_audit_at", sa.Text()),
        sa.Column("last_audit_vector_stored", sa.Integer(), server_default="0"),
        sa.Column("last_audit_foreshadow_stored", sa.Integer(), server_default="0"),
        sa.Column("last_audit_triples_extracted", sa.Integer(), server_default="0"),
        sa.Column("last_audit_quality_scores", postgresql.JSONB()),
        sa.Column("last_audit_issues", postgresql.JSONB()),
        sa.Column("target_words_per_chapter", sa.Integer(), server_default="2500"),
        sa.Column("audit_progress", sa.Text()),
        sa.Column("generation_prefs_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug", name="uq_novels_slug"),
    )
    op.create_index("idx_novels_user_id", "novels", ["user_id"])
    op.create_index("idx_novels_autopilot_status", "novels", ["autopilot_status"])
    op.create_index("idx_novels_current_stage", "novels", ["current_stage"])

    # ---- 章节 ----
    op.create_table(
        "chapters",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text()),
        sa.Column("content", sa.Text()),
        sa.Column("outline", sa.Text()),
        sa.Column("status", sa.Text(), server_default="draft"),
        sa.Column("tension_score", sa.Float(), server_default="50.0"),
        sa.Column("word_count", sa.Integer(), server_default="0"),
        sa.Column("generation_hint", sa.Text(), server_default=""),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", "number", name="uq_chapters_novel_number"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_chapters_novel"),
    )
    op.create_index("idx_chapters_novel_id", "chapters", ["novel_id"])
    op.create_index("idx_chapters_number", "chapters", ["novel_id", "number"])

    # ---- 章节节拍表 ----
    op.create_table(
        "beat_sheets",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("chapter_id", sa.Text(), nullable=False),
        sa.Column("data", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("chapter_id", name="uq_beat_sheets_chapter"),
        sa.ForeignKeyConstraint(["chapter_id"], ["chapters.id"], ondelete="CASCADE", name="fk_beat_sheets_chapter"),
    )
    op.create_index("idx_beat_sheets_chapter_id", "beat_sheets", ["chapter_id"])

    # ---- 三元组 ----
    op.create_table(
        "triples",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("predicate", sa.Text(), nullable=False),
        sa.Column("object", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer()),
        sa.Column("note", sa.Text()),
        sa.Column("entity_type", sa.Text()),
        sa.Column("importance", sa.Text()),
        sa.Column("location_type", sa.Text()),
        sa.Column("description", sa.Text()),
        sa.Column("first_appearance", sa.Integer()),
        sa.Column("confidence", sa.Float()),
        sa.Column("source_type", sa.Text()),
        sa.Column("subject_entity_id", sa.Text()),
        sa.Column("object_entity_id", sa.Text()),
        sa.Column("is_starred", sa.Integer(), server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_triples_novel"),
    )
    op.create_index("idx_triples_novel_id", "triples", ["novel_id"])
    op.create_index("idx_triples_subject", "triples", ["novel_id", "subject"])
    op.create_index("idx_triples_predicate", "triples", ["predicate"])
    op.create_index("idx_triples_entity_type", "triples", ["novel_id", "entity_type"])
    op.create_index("idx_triples_chapter", "triples", ["novel_id", "chapter_number"])
    op.create_index("idx_triples_source", "triples", ["novel_id", "source_type"])

    # 三元组关联章节（多对多）
    op.create_table(
        "triple_more_chapters",
        sa.Column("triple_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("triple_id", "chapter_number"),
        sa.ForeignKeyConstraint(["triple_id"], ["triples.id"], ondelete="CASCADE", name="fk_tmc_triple"),
    )
    op.create_index("idx_triple_more_chapters_triple", "triple_more_chapters", ["triple_id"])

    # 三元组标签
    op.create_table(
        "triple_tags",
        sa.Column("triple_id", sa.Text(), nullable=False),
        sa.Column("tag", sa.Text(), nullable=False),
        sa.PrimaryKeyConstraint("triple_id", "tag"),
        sa.ForeignKeyConstraint(["triple_id"], ["triples.id"], ondelete="CASCADE", name="fk_tt_triple"),
    )
    op.create_index("idx_triple_tags_triple", "triple_tags", ["triple_id"])

    # 三元组扩展属性
    op.create_table(
        "triple_attr",
        sa.Column("triple_id", sa.Text(), nullable=False),
        sa.Column("attr_key", sa.Text(), nullable=False),
        sa.Column("attr_value", sa.Text(), nullable=False, server_default=""),
        sa.PrimaryKeyConstraint("triple_id", "attr_key"),
        sa.ForeignKeyConstraint(["triple_id"], ["triples.id"], ondelete="CASCADE", name="fk_ta_triple"),
    )
    op.create_index("idx_triple_attr_triple", "triple_attr", ["triple_id"])

    # 三元组溯源
    op.create_table(
        "triple_provenance",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("triple_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("story_node_id", sa.Text()),
        sa.Column("chapter_element_id", sa.Text()),
        sa.Column("rule_id", sa.Text(), nullable=False),
        sa.Column("role", sa.Text(), nullable=False, server_default="primary"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["triple_id"], ["triples.id"], ondelete="CASCADE", name="fk_tp_triple"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_tp_novel"),
    )
    op.create_index("idx_triple_provenance_triple", "triple_provenance", ["triple_id"])
    op.create_index("idx_triple_provenance_novel", "triple_provenance", ["novel_id"])
    op.create_index("idx_triple_provenance_story_node", "triple_provenance", ["story_node_id"])
    # PostgreSQL 部分唯一索引（等价 SQLite 的 WHERE 子句）
    op.execute(
        "CREATE UNIQUE INDEX ux_triple_provenance_with_element "
        "ON triple_provenance (triple_id, rule_id, story_node_id, chapter_element_id) "
        "WHERE chapter_element_id IS NOT NULL"
    )
    op.execute(
        "CREATE UNIQUE INDEX ux_triple_provenance_null_element "
        "ON triple_provenance (triple_id, rule_id, COALESCE(story_node_id, '')) "
        "WHERE chapter_element_id IS NULL"
    )

    # ---- 知识库 ----
    op.create_table(
        "knowledge",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), server_default="1"),
        sa.Column("premise_lock", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", name="uq_knowledge_novel"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_knowledge_novel"),
    )

    # 章节摘要
    op.create_table(
        "chapter_summaries",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("knowledge_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("summary", sa.Text()),
        sa.Column("key_events", sa.Text()),
        sa.Column("open_threads", sa.Text()),
        sa.Column("consistency_note", sa.Text()),
        sa.Column("beat_sections", sa.Text()),
        sa.Column("micro_beats", sa.Text()),
        sa.Column("sync_status", sa.Text(), server_default="draft"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("knowledge_id", "chapter_number", name="uq_cs_knowledge_chapter"),
        sa.ForeignKeyConstraint(["knowledge_id"], ["knowledge.id"], ondelete="CASCADE", name="fk_cs_knowledge"),
    )
    op.create_index("idx_chapter_summaries_knowledge_id", "chapter_summaries", ["knowledge_id"])

    # ---- 章节审阅记录 ----
    op.create_table(
        "chapter_reviews",
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="draft"),
        sa.Column("memo", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("novel_id", "chapter_number"),
    )
    op.create_index("idx_chapter_reviews_novel", "chapter_reviews", ["novel_id"])

    # ---- 故事结构节点 ----
    op.create_table(
        "story_nodes",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("parent_id", sa.Text()),
        sa.Column("node_type", sa.Text(), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("order_index", sa.Integer(), nullable=False),
        sa.Column("planning_status", sa.Text(), server_default="draft"),
        sa.Column("planning_source", sa.Text(), server_default="manual"),
        sa.Column("chapter_start", sa.Integer()),
        sa.Column("chapter_end", sa.Integer()),
        sa.Column("chapter_count", sa.Integer(), server_default="0"),
        sa.Column("suggested_chapter_count", sa.Integer()),
        sa.Column("content", sa.Text()),
        sa.Column("outline", sa.Text()),
        sa.Column("word_count", sa.Integer(), server_default="0"),
        sa.Column("status", sa.Text(), server_default="draft"),
        sa.Column("themes", sa.Text()),
        sa.Column("key_events", sa.Text()),
        sa.Column("narrative_arc", sa.Text()),
        sa.Column("conflicts", sa.Text()),
        sa.Column("pov_character_id", sa.Text()),
        sa.Column("timeline_start", sa.Text()),
        sa.Column("timeline_end", sa.Text()),
        sa.Column("metadata", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.CheckConstraint("node_type IN ('part', 'volume', 'act', 'chapter')", name="ck_sn_node_type"),
        sa.CheckConstraint(
            "planning_status IN ('draft', 'ai_generated', 'user_edited', 'confirmed')",
            name="ck_sn_planning_status",
        ),
        sa.CheckConstraint("planning_source IN ('manual', 'ai_macro', 'ai_act')", name="ck_sn_planning_source"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_sn_novel"),
        sa.ForeignKeyConstraint(["parent_id"], ["story_nodes.id"], ondelete="CASCADE", name="fk_sn_parent"),
    )
    op.create_index("idx_story_nodes_novel_id", "story_nodes", ["novel_id"])

    # 章节元素关联
    op.create_table(
        "chapter_elements",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("chapter_id", sa.Text(), nullable=False),
        sa.Column("element_type", sa.Text(), nullable=False),
        sa.Column("element_id", sa.Text(), nullable=False),
        sa.Column("relation_type", sa.Text(), nullable=False),
        sa.Column("importance", sa.Text(), server_default="normal"),
        sa.Column("appearance_order", sa.Integer()),
        sa.Column("notes", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "chapter_id", "element_type", "element_id", "relation_type",
            name="uq_ce_chapter_element_relation"
        ),
        sa.CheckConstraint("element_type IN ('character', 'location', 'item', 'organization', 'event')", name="ck_ce_type"),
        sa.CheckConstraint("relation_type IN ('appears', 'mentioned', 'scene', 'uses', 'involved', 'occurs')", name="ck_ce_relation"),
        sa.CheckConstraint("importance IN ('major', 'normal', 'minor')", name="ck_ce_importance"),
        sa.ForeignKeyConstraint(["chapter_id"], ["story_nodes.id"], ondelete="CASCADE", name="fk_ce_chapter"),
    )
    op.create_index("idx_chapter_elements_chapter", "chapter_elements", ["chapter_id"])
    op.create_index("idx_chapter_elements_element", "chapter_elements", ["element_type", "element_id"])

    # 章节场景
    op.create_table(
        "chapter_scenes",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("chapter_id", sa.Text(), nullable=False),
        sa.Column("scene_number", sa.Integer(), nullable=False),
        sa.Column("location_id", sa.Text()),
        sa.Column("timeline", sa.Text()),
        sa.Column("summary", sa.Text()),
        sa.Column("purpose", sa.Text()),
        sa.Column("content", sa.Text()),
        sa.Column("word_count", sa.Integer(), server_default="0"),
        sa.Column("characters", sa.Text()),
        sa.Column("order_index", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("chapter_id", "scene_number", name="uq_cs_chapter_scene"),
        sa.ForeignKeyConstraint(["chapter_id"], ["story_nodes.id"], ondelete="CASCADE", name="fk_csc_chapter"),
    )
    op.create_index("idx_chapter_scenes_chapter", "chapter_scenes", ["chapter_id"])

    # ---- Bible（设定集）----
    op.create_table(
        "bibles",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("schema_version", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("extensions", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", name="uq_bibles_novel"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_bibles_novel"),
    )
    op.create_index("idx_bibles_novel_id", "bibles", ["novel_id"])

    # Bible 角色
    op.create_table(
        "bible_characters",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("mental_state", sa.Text(), server_default="NORMAL"),
        sa.Column("mental_state_reason", sa.Text(), server_default=""),
        sa.Column("verbal_tic", sa.Text(), server_default=""),
        sa.Column("idle_behavior", sa.Text(), server_default=""),
        sa.Column("core_belief", sa.Text(), nullable=False, server_default=""),
        sa.Column("moral_taboos_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("voice_profile_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("active_wounds_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("public_profile", sa.Text(), nullable=False, server_default=""),
        sa.Column("hidden_profile", sa.Text(), nullable=False, server_default=""),
        sa.Column("reveal_chapter", sa.Integer()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_bc_novel"),
    )
    op.create_index("idx_bible_characters_novel", "bible_characters", ["novel_id"])

    # Bible 角色关系
    op.create_table(
        "bible_character_relationships",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("character_id", sa.Text(), nullable=False),
        sa.Column("target_name", sa.Text(), nullable=False),
        sa.Column("relation", sa.Text(), nullable=False, server_default=""),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["character_id"], ["bible_characters.id"], ondelete="CASCADE", name="fk_bcr_character"),
    )
    op.create_index("idx_bible_char_rels_character", "bible_character_relationships", ["character_id"])

    # ---- 统一角色模型 ----
    op.create_table(
        "unified_characters",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("public_profile", sa.Text(), nullable=False, server_default=""),
        sa.Column("hidden_profile", sa.Text(), nullable=False, server_default=""),
        sa.Column("reveal_chapter", sa.Integer()),
        sa.Column("gender", sa.Text(), nullable=False, server_default=""),
        sa.Column("age", sa.Text(), nullable=False, server_default=""),
        sa.Column("appearance", sa.Text(), nullable=False, server_default=""),
        sa.Column("personality", sa.Text(), nullable=False, server_default=""),
        sa.Column("background", sa.Text(), nullable=False, server_default=""),
        sa.Column("core_motivation", sa.Text(), nullable=False, server_default=""),
        sa.Column("inner_lack", sa.Text(), nullable=False, server_default=""),
        sa.Column("role", sa.Text(), nullable=False, server_default=""),
        sa.Column("faction_id", sa.Text()),
        sa.Column("verbal_tic", sa.Text(), nullable=False, server_default=""),
        sa.Column("idle_behavior", sa.Text(), nullable=False, server_default=""),
        sa.Column("voice_style", sa.Text(), nullable=False, server_default=""),
        sa.Column("sentence_pattern", sa.Text(), nullable=False, server_default=""),
        sa.Column("speech_tempo", sa.Text(), nullable=False, server_default=""),
        sa.Column("core_belief", sa.Text(), nullable=False, server_default=""),
        sa.Column("moral_taboos_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("active_wounds_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("mental_state", sa.Text(), nullable=False, server_default="NORMAL"),
        sa.Column("mental_state_reason", sa.Text(), nullable=False, server_default=""),
        sa.Column("emotional_arc_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("current_state_summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("last_updated_chapter", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_uc_novel"),
    )
    op.create_index("idx_unified_characters_novel", "unified_characters", ["novel_id"])

    op.create_table(
        "unified_character_relationships",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("character_id", sa.Text(), nullable=False),
        sa.Column("target_id", sa.Text()),
        sa.Column("target_name", sa.Text(), nullable=False),
        sa.Column("relation", sa.Text(), nullable=False, server_default=""),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["character_id"], ["unified_characters.id"], ondelete="CASCADE", name="fk_ucr_character"),
    )

    # ---- Bible 世界设定/地点/时间线/风格 ----
    op.create_table(
        "bible_world_settings",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("setting_type", sa.Text(), nullable=False, server_default="other"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_bws_novel"),
    )
    op.create_index("idx_bible_world_novel", "bible_world_settings", ["novel_id"])

    op.create_table(
        "bible_locations",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("location_type", sa.Text(), nullable=False, server_default="other"),
        sa.Column("parent_id", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_bl_novel"),
    )
    op.create_index("idx_bible_locations_novel", "bible_locations", ["novel_id"])

    op.create_table(
        "bible_timeline_notes",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("event", sa.Text(), nullable=False, server_default=""),
        sa.Column("time_point", sa.Text(), nullable=False, server_default=""),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_btn_novel"),
    )
    op.create_index("idx_bible_timeline_novel", "bible_timeline_notes", ["novel_id", "sort_order"])

    op.create_table(
        "bible_style_notes",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_bsn_novel"),
    )
    op.create_index("idx_bible_style_novel", "bible_style_notes", ["novel_id"])

    # ---- 故事线 + 里程碑 ----
    op.create_table(
        "storylines",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("storyline_type", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("estimated_chapter_start", sa.Integer(), nullable=False),
        sa.Column("estimated_chapter_end", sa.Integer(), nullable=False),
        sa.Column("current_milestone_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("extensions", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_sl_novel"),
    )
    op.create_index("idx_storylines_novel", "storylines", ["novel_id"])

    op.create_table(
        "storyline_milestones",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("storyline_id", sa.Text(), nullable=False),
        sa.Column("milestone_order", sa.Integer(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False, server_default=""),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("target_chapter_start", sa.Integer(), nullable=False),
        sa.Column("target_chapter_end", sa.Integer(), nullable=False),
        sa.Column("prerequisite_list", sa.Text(), nullable=False, server_default=""),
        sa.Column("milestone_triggers", sa.Text(), nullable=False, server_default=""),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("storyline_id", "milestone_order", name="uq_sm_storyline_order"),
        sa.ForeignKeyConstraint(["storyline_id"], ["storylines.id"], ondelete="CASCADE", name="fk_sm_storyline"),
    )
    op.create_index("idx_storyline_milestones_storyline", "storyline_milestones", ["storyline_id"])

    # ---- 情节弧 + 剧情点 ----
    op.create_table(
        "plot_arcs",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False, server_default="default"),
        sa.Column("display_name", sa.Text(), nullable=False, server_default=""),
        sa.Column("extensions", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", "slug", name="uq_pa_novel_slug"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_pa_novel"),
    )
    op.create_index("idx_plot_arcs_novel", "plot_arcs", ["novel_id"])
    op.create_index("idx_plot_arcs_novel_slug", "plot_arcs", ["novel_id", "slug"])

    op.create_table(
        "plot_points",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("plot_arc_id", sa.Text(), nullable=False),
        sa.Column("sort_order", sa.Integer(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("point_type", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("tension", sa.Integer(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("plot_arc_id", "chapter_number", name="uq_pp_arc_chapter"),
        sa.ForeignKeyConstraint(["plot_arc_id"], ["plot_arcs.id"], ondelete="CASCADE", name="fk_pp_arc"),
    )
    op.create_index("idx_plot_points_arc", "plot_points", ["plot_arc_id", "sort_order"])

    # ---- 事件溯源 ----
    op.create_table(
        "entity_base",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("core_attributes", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_eb_novel"),
    )
    op.create_index("idx_entity_base_novel", "entity_base", ["novel_id", "entity_type"])

    op.create_table(
        "narrative_events",
        sa.Column("event_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("event_summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("mutations", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("tags", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("timestamp_ts", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("event_id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_ne_novel"),
    )
    op.create_index("idx_narrative_events_novel_chapter", "narrative_events", ["novel_id", "chapter_number"])

    # ---- 文风金库 ----
    op.create_table(
        "voice_vault",
        sa.Column("sample_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("scene_type", sa.Text()),
        sa.Column("ai_original", sa.Text(), nullable=False),
        sa.Column("author_refined", sa.Text(), nullable=False),
        sa.Column("diff_analysis", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("sample_id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_vv_novel"),
    )
    op.create_index("idx_voice_vault_novel", "voice_vault", ["novel_id", "chapter_number"])

    op.create_table(
        "voice_fingerprint",
        sa.Column("fingerprint_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("pov_character_id", sa.Text()),
        sa.Column("adjective_density", sa.Float()),
        sa.Column("avg_sentence_length", sa.Float()),
        sa.Column("sentence_count", sa.Integer()),
        sa.Column("sample_count", sa.Integer()),
        sa.Column("last_updated", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("fingerprint_id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_vf_novel"),
    )
    op.create_index("idx_voice_fingerprint_novel", "voice_fingerprint", ["novel_id"])

    # ---- 伏笔注册表 + 伏笔表 ----
    op.create_table(
        "novel_foreshadow_registry",
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("novel_id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_nfr_novel"),
    )

    op.create_table(
        "foreshadows",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("planted_chapter", sa.Integer(), nullable=False),
        sa.Column("due_chapter", sa.Integer()),
        sa.Column("resolved_chapter", sa.Integer()),
        sa.Column("status", sa.Text(), nullable=False, server_default="planted"),
        sa.Column("importance", sa.Integer(), nullable=False, server_default="2"),
        sa.Column("subtext_type", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_fs_novel"),
    )
    op.create_index("idx_foreshadows_novel_status", "foreshadows", ["novel_id", "status"])
    op.create_index("idx_foreshadows_due", "foreshadows", ["novel_id", "due_chapter"])

    # ---- 文风漂移监控 ----
    op.create_table(
        "chapter_style_scores",
        sa.Column("score_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("adjective_density", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("avg_sentence_length", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("sentence_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("similarity_score", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("computed_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("score_id"),
        sa.UniqueConstraint("novel_id", "chapter_number", name="uq_css_novel_chapter"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_css_novel"),
    )
    op.create_index("idx_chapter_style_scores_novel", "chapter_style_scores", ["novel_id", "chapter_number"])

    # ---- 语义化快照系统 ----
    op.create_table(
        "novel_snapshots",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("parent_snapshot_id", sa.Text()),
        sa.Column("branch_name", sa.Text(), nullable=False, server_default="main"),
        sa.Column("trigger_type", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("chapter_pointers", postgresql.JSONB(), nullable=False),
        sa.Column("bible_state", postgresql.JSONB()),
        sa.Column("foreshadow_state", postgresql.JSONB()),
        sa.Column("graph_state", postgresql.JSONB()),
        sa.Column("story_state", postgresql.JSONB(), server_default="{}"),
        sa.Column("character_masks", postgresql.JSONB(), server_default="{}"),
        sa.Column("emotion_ledger", postgresql.JSONB(), server_default="{}"),
        sa.Column("active_foreshadows", postgresql.JSONB(), server_default="[]"),
        sa.Column("outline", sa.Text(), server_default=""),
        sa.Column("recent_chapters_summary", sa.Text(), server_default=""),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_ns_novel"),
        sa.ForeignKeyConstraint(["parent_snapshot_id"], ["novel_snapshots.id"], ondelete="SET NULL", name="fk_ns_parent"),
    )
    op.create_index("idx_novel_snapshots_novel", "novel_snapshots", ["novel_id"])
    op.create_index("idx_novel_snapshots_branch", "novel_snapshots", ["novel_id", "branch_name"])

    # ---- 世界线 Checkpoint 系统 ----
    op.create_table(
        "novel_checkpoints",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("parent_id", sa.Text()),
        sa.Column("branch_name", sa.Text(), nullable=False, server_default="main"),
        sa.Column("trigger_type", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text()),
        sa.Column("chapter_pointers", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("anchor_chapter", sa.Integer()),
        sa.Column("story_state", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("character_masks", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("emotion_ledger", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("active_foreshadows", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("outline", sa.Text(), nullable=False, server_default=""),
        sa.Column("recent_summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("bible_state", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("foreshadow_state", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("is_active", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_nc_novel"),
    )
    op.create_index("idx_novel_checkpoints_novel_id", "novel_checkpoints", ["novel_id", sa.text("created_at DESC")])
    op.create_index("idx_novel_checkpoints_parent_id", "novel_checkpoints", ["parent_id"])

    op.create_table(
        "novel_branches",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("head_id", sa.Text(), nullable=False),
        sa.Column("is_default", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("storyline_id", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", "name", name="uq_nb_novel_name"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_nb_novel"),
    )
    op.create_index("idx_novel_branches_novel_id", "novel_branches", ["novel_id"])

    # ---- 章节演进快照 ----
    op.create_table(
        "chapter_evolution_snapshots",
        sa.Column("snapshot_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("branch_id", sa.Text(), nullable=False, server_default="main"),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("schema_version", sa.Text(), nullable=False, server_default="v2.0"),
        sa.Column("status", sa.Text(), nullable=False, server_default="active"),
        sa.Column("opening_state_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("delta_actions_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("machine_state_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("override_patches_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("ending_state_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("source_refs_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("conflicts_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("snapshot_id"),
    )
    op.create_index(
        "idx_chapter_evolution_snapshots_active",
        "chapter_evolution_snapshots",
        ["novel_id", "branch_id", "status", "chapter_number"],
    )
    op.create_index(
        "idx_chapter_evolution_snapshots_chapter",
        "chapter_evolution_snapshots",
        ["novel_id", "branch_id", "chapter_number", "updated_at"],
    )

    op.create_table(
        "chapter_evolution_action_log",
        sa.Column("action_id", sa.Text(), nullable=False),
        sa.Column("snapshot_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("branch_id", sa.Text(), nullable=False, server_default="main"),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("action_type", sa.Text(), nullable=False),
        sa.Column("payload_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("source_ref_json", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="1.0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("action_id"),
    )
    op.create_index("idx_chapter_evolution_action_log_snapshot", "chapter_evolution_action_log", ["snapshot_id"])
    op.create_index(
        "idx_chapter_evolution_action_log_novel_chapter",
        "chapter_evolution_action_log",
        ["novel_id", "branch_id", "chapter_number"],
    )

    op.create_table(
        "chapter_evolution_conflicts",
        sa.Column("conflict_id", sa.Text(), nullable=False),
        sa.Column("snapshot_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("branch_id", sa.Text(), nullable=False, server_default="main"),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("conflict_type", sa.Text(), nullable=False),
        sa.Column("level", sa.Text(), nullable=False, server_default="blocking"),
        sa.Column("message", sa.Text(), nullable=False, server_default=""),
        sa.Column("payload_json", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("resolution_status", sa.Text(), nullable=False, server_default="open"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("resolved_at", sa.TIMESTAMP(timezone=True)),
        sa.PrimaryKeyConstraint("conflict_id"),
    )
    op.create_index(
        "idx_chapter_evolution_conflicts_open",
        "chapter_evolution_conflicts",
        ["novel_id", "branch_id", "resolution_status", "chapter_number"],
    )

    # ---- 提示词广场系统 ----
    op.create_table(
        "prompt_templates",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("category", sa.Text(), nullable=False, server_default="user"),
        sa.Column("version", sa.Text(), nullable=False, server_default="1.0.0"),
        sa.Column("author", sa.Text(), server_default=""),
        sa.Column("icon", sa.Text(), server_default="📦"),
        sa.Column("color", sa.Text(), server_default="#6b7280"),
        sa.Column("is_builtin", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("metadata", postgresql.JSONB(), nullable=False, server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "prompt_nodes",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("template_id", sa.Text(), nullable=False),
        sa.Column("node_key", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("category", sa.Text(), nullable=False, server_default="generation"),
        sa.Column("source", sa.Text(), server_default=""),
        sa.Column("output_format", sa.Text(), server_default="text"),
        sa.Column("contract_module", sa.Text()),
        sa.Column("contract_model", sa.Text()),
        sa.Column("tags", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("variables", postgresql.JSONB(), nullable=False, server_default="[]"),
        sa.Column("system_file", sa.Text()),
        sa.Column("is_builtin", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("active_version_id", sa.Text()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("node_key", name="uq_pn_node_key"),
        sa.ForeignKeyConstraint(["template_id"], ["prompt_templates.id"], ondelete="CASCADE", name="fk_pn_template"),
    )
    op.create_index("idx_prompt_nodes_template", "prompt_nodes", ["template_id"])
    op.create_index("idx_prompt_nodes_category", "prompt_nodes", ["category"])

    op.create_table(
        "prompt_versions",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("node_id", sa.Text(), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("system_prompt", sa.Text(), nullable=False, server_default=""),
        sa.Column("user_template", sa.Text(), nullable=False, server_default=""),
        sa.Column("change_summary", sa.Text(), server_default=""),
        sa.Column("created_by", sa.Text(), server_default="system"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("node_id", "version_number", name="uq_pv_node_version"),
        sa.ForeignKeyConstraint(["node_id"], ["prompt_nodes.id"], ondelete="CASCADE", name="fk_pv_node"),
    )
    op.create_index("idx_prompt_versions_node", "prompt_versions", ["node_id"])
    op.create_index("idx_prompt_versions_node_ver", "prompt_versions", ["node_id", sa.text("version_number DESC")])

    # ---- CPMS 工作流 ----
    op.create_table(
        "prompt_workflows",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("is_builtin", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "prompt_bindings",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("workflow_id", sa.Text(), nullable=False),
        sa.Column("node_key", sa.Text(), nullable=False),
        sa.Column("slot", sa.Text(), nullable=False, server_default="system_main"),
        sa.Column("priority", sa.Integer(), nullable=False, server_default="50"),
        sa.Column("is_required", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("enabled", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("workflow_id", "node_key", "slot", name="uq_pb_wf_node_slot"),
        sa.ForeignKeyConstraint(["workflow_id"], ["prompt_workflows.id"], ondelete="CASCADE", name="fk_pb_workflow"),
    )
    op.create_index("idx_prompt_bindings_workflow", "prompt_bindings", ["workflow_id"])
    op.create_index("idx_prompt_bindings_node", "prompt_bindings", ["node_key"])

    op.create_table(
        "variable_registry",
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("display_name", sa.Text(), nullable=False, server_default=""),
        sa.Column("type", sa.Text(), nullable=False, server_default="string"),
        sa.Column("scope", sa.Text(), nullable=False, server_default="chapter"),
        sa.Column("is_required", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("default_value", sa.Text()),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("source", sa.Text(), server_default=""),
        sa.Column("enum_values", postgresql.JSONB(), server_default="[]"),
        sa.Column("examples", postgresql.JSONB(), server_default="[]"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("name"),
    )
    op.create_index("idx_variable_registry_scope", "variable_registry", ["scope"])
    op.create_index("idx_variable_registry_type", "variable_registry", ["type"])

    op.create_table(
        "prompt_debug_logs",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("node_key", sa.Text(), nullable=False),
        sa.Column("workflow_id", sa.Text()),
        sa.Column("variables_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("rendered_system", sa.Text(), server_default=""),
        sa.Column("rendered_user", sa.Text(), server_default=""),
        sa.Column("llm_response", sa.Text(), server_default=""),
        sa.Column("cot_trace", sa.Text(), server_default=""),
        sa.Column("token_usage", postgresql.JSONB(), server_default="{}"),
        sa.Column("duration_ms", sa.Integer(), server_default="0"),
        sa.Column("status", sa.Text(), server_default="pending"),
        sa.Column("error_message", sa.Text(), server_default=""),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_prompt_debug_node", "prompt_debug_logs", ["node_key"])
    op.create_index("idx_prompt_debug_workflow", "prompt_debug_logs", ["workflow_id"])
    op.create_index("idx_prompt_debug_status", "prompt_debug_logs", ["status"])
    op.create_index("idx_prompt_debug_created", "prompt_debug_logs", [sa.text("created_at DESC")])

    # ---- DAG 版本管理 ----
    op.create_table(
        "dag_versions",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("dag_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("nodes_json", postgresql.JSONB(), nullable=False),
        sa.Column("edges_json", postgresql.JSONB(), nullable=False),
        sa.Column("fingerprint", sa.Text(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", "version", name="uq_dv_novel_version"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_dv_novel"),
    )
    op.create_index("idx_dag_versions_novel", "dag_versions", ["novel_id"])
    op.create_index("idx_dag_versions_novel_version", "dag_versions", ["novel_id", "version"])
    op.create_index("idx_dag_versions_updated_at", "dag_versions", ["novel_id", sa.text("updated_at DESC")])

    # ---- Bible 道具 ----
    op.create_table(
        "bible_props",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("is_key", sa.Integer(), server_default="0"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_bp_novel"),
    )

    # ---- 统一道具 + 事件 ----
    op.create_table(
        "unified_props",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("status", sa.Text(), server_default="available"),
        sa.Column("holder_id", sa.Text()),
        sa.Column("history_json", postgresql.JSONB(), server_default="[]"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_up_novel"),
    )
    op.create_index("idx_unified_props_novel", "unified_props", ["novel_id"])

    op.create_table(
        "prop_events",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("prop_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("actor_id", sa.Text()),
        sa.Column("metadata_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["prop_id"], ["unified_props.id"], ondelete="CASCADE", name="fk_pe_prop"),
    )
    op.create_index("idx_prop_events_prop", "prop_events", ["prop_id"])
    op.create_index("idx_prop_events_novel", "prop_events", ["novel_id", "chapter_number"])

    op.create_table(
        "prop_snapshots",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("prop_id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text()),
        sa.Column("holder_id", sa.Text()),
        sa.Column("metadata_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["prop_id"], ["unified_props.id"], ondelete="CASCADE", name="fk_ps_prop"),
    )
    op.create_index("idx_prop_snapshots_prop", "prop_snapshots", ["prop_id"])
    op.create_index("idx_prop_snapshots_novel", "prop_snapshots", ["novel_id", "chapter_number"])

    # ---- 章节守卫快照 ----
    op.create_table(
        "chapter_guardrail_snapshots",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("guardrail_type", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False, server_default="pass"),
        sa.Column("message", sa.Text(), server_default=""),
        sa.Column("metadata_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_chapter_guardrail_novel_chapter", "chapter_guardrail_snapshots", ["novel_id", "chapter_number"])

    # ---- 稿件实体仓储 ----
    op.create_table(
        "manuscript_entities",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("entity_type", sa.Text(), nullable=False),
        sa.Column("entity_name", sa.Text(), nullable=False),
        sa.Column("entity_id", sa.Text()),
        sa.Column("mentions_json", postgresql.JSONB(), server_default="[]"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_manuscript_entities_novel_chapter", "manuscript_entities", ["novel_id", "chapter_number"])

    # ---- 读者模拟记录 ----
    op.create_table(
        "reader_simulations",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("reader_profile", sa.Text(), nullable=False),
        sa.Column("reaction_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("engagement_score", sa.Float()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_reader_simulations_novel_chapter", "reader_simulations", ["novel_id", "chapter_number"])

    # ---- 自定义技能 ----
    op.create_table(
        "custom_skills",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), server_default=""),
        sa.Column("prompt_template", sa.Text(), server_default=""),
        sa.Column("config_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_cs_novel"),
    )
    op.create_index("idx_custom_skills_novel", "custom_skills", ["novel_id"])

    # ---- 反 AI 检测审计 ----
    op.create_table(
        "anti_ai_audit_logs",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer(), nullable=False),
        sa.Column("audit_type", sa.Text(), nullable=False),
        sa.Column("score", sa.Float()),
        sa.Column("flagged", sa.Integer(), server_default="0"),
        sa.Column("details_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_anti_ai_audit_novel_chapter", "anti_ai_audit_logs", ["novel_id", "chapter_number"])

    # ---- AI 调用变量中枢（Variable Hub）----
    op.create_table(
        "ai_invocation_variables",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        sa.Column("value", sa.Text(), server_default=""),
        sa.Column("value_type", sa.Text(), server_default="string"),
        sa.Column("context_key", sa.Text(), server_default=""),
        sa.Column("source_trace_id", sa.Text(), server_default=""),
        sa.Column("source_node_key", sa.Text(), server_default=""),
        sa.Column("lineage_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("display_name", sa.Text(), server_default=""),
        sa.Column("scope", sa.Text(), server_default="global"),
        sa.Column("stage", sa.Text(), server_default="setup"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("idx_ai_invocation_variables_key_context", "ai_invocation_variables", ["key", "context_key"])
    op.create_index("idx_ai_invocation_variables_context", "ai_invocation_variables", ["context_key"])

    # ---- 治理仓库 ----
    op.create_table(
        "governance_records",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("record_type", sa.Text(), nullable=False),
        sa.Column("chapter_number", sa.Integer()),
        sa.Column("policy_name", sa.Text()),
        sa.Column("status", sa.Text(), server_default="active"),
        sa.Column("payload_json", postgresql.JSONB(), server_default="{}"),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_gr_novel"),
    )
    op.create_index("idx_governance_records_novel_type", "governance_records", ["novel_id", "record_type"])

    # ============================================================
    # 外键约束：novels.user_id → users(id)
    # 注：超导智联 users 表已存在，此处只添加外键引用
    # ============================================================
    # 使用 IF NOT EXISTS 兼容（避免 users 表 schema 不一致时阻塞）
    op.execute(
        "ALTER TABLE novels "
        "ADD CONSTRAINT fk_novels_user "
        "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE "
        "NOT VALID"
    )
    op.execute(
        "ALTER TABLE user_llm_config "
        "ADD CONSTRAINT fk_user_llm_config_user "
        "FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE"
    )


def downgrade() -> None:
    # 按依赖反序删除
    tables = [
        "governance_records",
        "ai_invocation_variables",
        "anti_ai_audit_logs",
        "custom_skills",
        "reader_simulations",
        "manuscript_entities",
        "chapter_guardrail_snapshots",
        "prop_snapshots",
        "prop_events",
        "unified_props",
        "bible_props",
        "dag_versions",
        "prompt_debug_logs",
        "variable_registry",
        "prompt_bindings",
        "prompt_workflows",
        "prompt_versions",
        "prompt_nodes",
        "prompt_templates",
        "chapter_evolution_conflicts",
        "chapter_evolution_action_log",
        "chapter_evolution_snapshots",
        "novel_branches",
        "novel_checkpoints",
        "novel_snapshots",
        "chapter_style_scores",
        "foreshadows",
        "novel_foreshadow_registry",
        "voice_fingerprint",
        "voice_vault",
        "narrative_events",
        "entity_base",
        "plot_points",
        "plot_arcs",
        "storyline_milestones",
        "storylines",
        "bible_style_notes",
        "bible_timeline_notes",
        "bible_locations",
        "bible_world_settings",
        "unified_character_relationships",
        "unified_characters",
        "bible_character_relationships",
        "bible_characters",
        "bibles",
        "chapter_scenes",
        "chapter_elements",
        "story_nodes",
        "chapter_reviews",
        "chapter_summaries",
        "knowledge",
        "triple_provenance",
        "triple_attr",
        "triple_tags",
        "triple_more_chapters",
        "triples",
        "beat_sheets",
        "chapters",
        "novels",
        "llm_profiles",
        "llm_config_meta",
        "embedding_config",
        "user_llm_config",
        "llm_config",
    ]
    for table in tables:
        op.execute(f"DROP TABLE IF EXISTS {table} CASCADE")
