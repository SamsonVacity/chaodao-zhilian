"""Worldbuilding + CausalEdge + NarrativeMemory PG 表

为 PG 多用户改造新增以下表：
- worldbuilding: 世界观构建
- causal_edges: 因果边
- narrative_entities: 叙事实体
- memory_atoms: 记忆原子
- memory_projections: 记忆投影
- memory_calibration_actions: 校准操作

所有表带 novel_id → novels(id) 外键，实现多用户隔离。
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    _bind = op.get_bind()

    def _table_exists(name):
        r = _bind.execute(
            sa.text("SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_name = :n)"),
            {"n": name},
        )
        return r.scalar()

    def _safe_create_table(table_name, *args, **kwargs):
        if not _table_exists(table_name):
            return op.create_table(table_name, *args, **kwargs)

    def _safe_create_index(index_name, *args, **kwargs):
        r = _bind.execute(
            sa.text("SELECT EXISTS (SELECT FROM pg_indexes WHERE indexname = :n)"),
            {"n": index_name},
        )
        if not r.scalar():
            return op.create_index(index_name, *args, **kwargs)

    # ── worldbuilding ──────────────────────────────────────
    _safe_create_table(
        "worldbuilding",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("power_system", sa.Text(), server_default=""),
        sa.Column("physics_rules", sa.Text(), server_default=""),
        sa.Column("magic_tech", sa.Text(), server_default=""),
        sa.Column("terrain", sa.Text(), server_default=""),
        sa.Column("climate", sa.Text(), server_default=""),
        sa.Column("resources", sa.Text(), server_default=""),
        sa.Column("ecology", sa.Text(), server_default=""),
        sa.Column("politics", sa.Text(), server_default=""),
        sa.Column("economy", sa.Text(), server_default=""),
        sa.Column("class_system", sa.Text(), server_default=""),
        sa.Column("history", sa.Text(), server_default=""),
        sa.Column("religion", sa.Text(), server_default=""),
        sa.Column("taboos", sa.Text(), server_default=""),
        sa.Column("food_clothing", sa.Text(), server_default=""),
        sa.Column("language_slang", sa.Text(), server_default=""),
        sa.Column("entertainment", sa.Text(), server_default=""),
        sa.Column("schema_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("dimensions", postgresql.JSONB, server_default="{}", nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("novel_id", name="uq_worldbuilding_novel"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_worldbuilding_novel"),
    )
    _safe_create_index("idx_worldbuilding_novel_id", "worldbuilding", ["novel_id"])

    # ── causal_edges ───────────────────────────────────────
    _safe_create_table(
        "causal_edges",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("source_event_summary", sa.Text(), nullable=False),
        sa.Column("source_chapter", sa.Integer(), nullable=False),
        sa.Column("causal_type", sa.Text(), nullable=False),
        sa.Column("target_event_summary", sa.Text(), nullable=False),
        sa.Column("target_chapter", sa.Integer()),
        sa.Column("strength", sa.Float(), server_default="0.8"),
        sa.Column("confidence", sa.Float(), server_default="0.7"),
        sa.Column("state_change", sa.Text(), server_default=""),
        sa.Column("involved_characters", postgresql.JSONB, server_default="[]"),
        sa.Column("is_resolved", sa.Integer(), server_default="0"),
        sa.Column("resolved_chapter", sa.Integer()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_causal_edges_novel"),
    )
    _safe_create_index("idx_causal_edges_novel_id", "causal_edges", ["novel_id"])
    _safe_create_index("idx_causal_edges_character", "causal_edges", ["novel_id", sa.text("(involved_characters::text)")])

    # ── narrative_entities ─────────────────────────────────
    _safe_create_table(
        "narrative_entities",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), server_default="character"),
        sa.Column("canonical_name", sa.Text(), server_default=""),
        sa.Column("aliases_json", postgresql.JSONB, server_default="[]"),
        sa.Column("lifecycle_status", sa.Text(), server_default="active"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_narrative_entities_novel"),
    )
    _safe_create_index("idx_narrative_entities_novel", "narrative_entities", ["novel_id"])

    # ── memory_atoms ───────────────────────────────────────
    _safe_create_table(
        "memory_atoms",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("entity_id", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), server_default="character"),
        sa.Column("memory_type", sa.Text(), server_default="fact"),
        sa.Column("scope", sa.Text(), server_default="global"),
        sa.Column("source", sa.Text(), server_default="manual"),
        sa.Column("status", sa.Text(), server_default="candidate"),
        sa.Column("payload_json", postgresql.JSONB, server_default="{}"),
        sa.Column("chapter_number", sa.Integer()),
        sa.Column("text_span", sa.Text(), server_default=""),
        sa.Column("confidence", sa.Float(), server_default="0.5"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_memory_atoms_novel"),
    )
    _safe_create_index("idx_memory_atoms_novel_entity", "memory_atoms", ["novel_id", "entity_id"])
    _safe_create_index("idx_memory_atoms_chapter", "memory_atoms", ["novel_id", "chapter_number"])
    _safe_create_index(
        "idx_memory_atoms_dedupe",
        "memory_atoms",
        ["novel_id", "entity_id", "memory_type", "source", "chapter_number", "text_span"],
    )

    # ── memory_projections ─────────────────────────────────
    _safe_create_table(
        "memory_projections",
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("entity_id", sa.Text(), nullable=False),
        sa.Column("entity_type", sa.Text(), server_default="character"),
        sa.Column("projection_type", sa.Text(), server_default="character"),
        sa.Column("version", sa.Integer(), server_default="1"),
        sa.Column("projection_json", postgresql.JSONB, server_default="{}"),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.PrimaryKeyConstraint("novel_id", "entity_id", "projection_type"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_memory_projections_novel"),
    )

    # ── memory_calibration_actions ─────────────────────────
    _safe_create_table(
        "memory_calibration_actions",
        sa.Column("id", sa.Text(), nullable=False),
        sa.Column("novel_id", sa.Text(), nullable=False),
        sa.Column("atom_id", sa.Text(), nullable=False),
        sa.Column("action", sa.Text(), server_default="confirm"),
        sa.Column("note", sa.Text(), server_default=""),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["novel_id"], ["novels.id"], ondelete="CASCADE", name="fk_memory_calib_novel"),
    )
    _safe_create_index("idx_memory_calib_atom", "memory_calibration_actions", ["atom_id"])


def downgrade() -> None:
    tables = [
        "memory_calibration_actions",
        "memory_projections",
        "memory_atoms",
        "narrative_entities",
        "causal_edges",
        "worldbuilding",
    ]
    for table in tables:
        op.execute(f"DROP TABLE IF EXISTS {table} CASCADE")
