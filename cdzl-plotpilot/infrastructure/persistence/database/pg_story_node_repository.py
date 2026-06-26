"""PostgreSQL 故事结构节点仓储。

多用户改造：将 StoryNode 实体持久化到 PostgreSQL。
themes/key_events/conflicts 存为 JSON 字符串（TEXT），metadata 存为 JSONB。
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import List, Optional

from domain.structure.story_node import StoryNode, NodeType, StoryTree, PlanningStatus, PlanningSource

logger = logging.getLogger(__name__)


class PgStoryNodeRepository:
    """PostgreSQL 故事结构节点仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            from infrastructure.persistence.database.pg_connection import get_pg_pool
            self._pool = await get_pg_pool()
        return self._pool

    @staticmethod
    def _now() -> datetime:
        return datetime.now(timezone.utc)

    # ── row → entity ──────────────────────────────────────────────────────

    def _row_to_entity(self, row) -> StoryNode:
        """将 asyncpg Record 转换为 StoryNode 实体"""
        return StoryNode(
            id=row["id"],
            novel_id=row["novel_id"],
            parent_id=row["parent_id"],
            node_type=NodeType(row["node_type"]),
            number=row["number"],
            title=row["title"],
            description=row["description"],
            order_index=row["order_index"],
            planning_status=PlanningStatus(row.get("planning_status", "draft")),
            planning_source=PlanningSource(row.get("planning_source", "manual")),
            chapter_start=row["chapter_start"],
            chapter_end=row["chapter_end"],
            chapter_count=row["chapter_count"],
            suggested_chapter_count=row.get("suggested_chapter_count"),
            content=row["content"],
            outline=row.get("outline"),
            word_count=row["word_count"],
            status=row["status"],
            themes=row.get("themes", "[]"),
            key_events=row.get("key_events", "[]"),
            narrative_arc=row.get("narrative_arc"),
            conflicts=row.get("conflicts", "[]"),
            pov_character_id=row.get("pov_character_id"),
            timeline_start=row.get("timeline_start"),
            timeline_end=row.get("timeline_end"),
            metadata=row.get("metadata", "{}"),
            created_at=row["created_at"],
            updated_at=row["updated_at"],
        )

    # ── async CRUD ────────────────────────────────────────────────────────

    async def save(self, node: StoryNode) -> StoryNode:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO story_nodes (
                       id, novel_id, parent_id, node_type, number, title, description, order_index,
                       planning_status, planning_source,
                       chapter_start, chapter_end, chapter_count, suggested_chapter_count,
                       content, outline, word_count, status,
                       themes, key_events, narrative_arc, conflicts,
                       pov_character_id, timeline_start, timeline_end,
                       metadata, created_at, updated_at)
                   VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
                           $19,$20,$21,$22,$23,$24,$25,$26::jsonb,$27,$28)""",
                node.id, node.novel_id, node.parent_id, node.node_type.value,
                node.number, node.title, node.description, node.order_index,
                node.planning_status.value, node.planning_source.value,
                node.chapter_start, node.chapter_end, node.chapter_count,
                node.suggested_chapter_count,
                node.content, node.outline, node.word_count, node.status,
                json.dumps(node.themes, ensure_ascii=False),
                json.dumps(node.key_events, ensure_ascii=False),
                node.narrative_arc,
                json.dumps(node.conflicts, ensure_ascii=False),
                node.pov_character_id, node.timeline_start, node.timeline_end,
                json.dumps(node.metadata, ensure_ascii=False),
                node.created_at, node.updated_at,
            )
        return node

    async def update(self, node: StoryNode) -> StoryNode:
        node.updated_at = self._now()
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                """UPDATE story_nodes SET
                       parent_id = $1, node_type = $2, number = $3, title = $4,
                       description = $5, order_index = $6,
                       planning_status = $7, planning_source = $8,
                       chapter_start = $9, chapter_end = $10, chapter_count = $11,
                       suggested_chapter_count = $12,
                       content = $13, outline = $14, word_count = $15, status = $16,
                       themes = $17, key_events = $18, narrative_arc = $19,
                       conflicts = $20, pov_character_id = $21,
                       timeline_start = $22, timeline_end = $23,
                       metadata = $24::jsonb,
                       updated_at = $25
                   WHERE id = $26""",
                node.parent_id, node.node_type.value, node.number, node.title,
                node.description, node.order_index,
                node.planning_status.value, node.planning_source.value,
                node.chapter_start, node.chapter_end, node.chapter_count,
                node.suggested_chapter_count,
                node.content, node.outline, node.word_count, node.status,
                json.dumps(node.themes, ensure_ascii=False),
                json.dumps(node.key_events, ensure_ascii=False),
                node.narrative_arc,
                json.dumps(node.conflicts, ensure_ascii=False),
                node.pov_character_id, node.timeline_start, node.timeline_end,
                json.dumps(node.metadata, ensure_ascii=False),
                node.updated_at,
                node.id,
            )
        return node

    async def save_batch(self, nodes: List[StoryNode]) -> List[StoryNode]:
        if not nodes:
            return nodes
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                for node in nodes:
                    try:
                        await conn.execute(
                            """INSERT INTO story_nodes (
                                   id, novel_id, parent_id, node_type, number, title, description, order_index,
                                   planning_status, planning_source,
                                   chapter_start, chapter_end, chapter_count, suggested_chapter_count,
                                   content, outline, word_count, status,
                                   themes, key_events, narrative_arc, conflicts,
                                   pov_character_id, timeline_start, timeline_end,
                                   metadata, created_at, updated_at)
                               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
                                       $19,$20,$21,$22,$23,$24,$25,$26::jsonb,$27,$28)
                               ON CONFLICT(id) DO UPDATE SET
                                   novel_id = EXCLUDED.novel_id,
                                   parent_id = EXCLUDED.parent_id,
                                   node_type = EXCLUDED.node_type,
                                   number = EXCLUDED.number,
                                   title = EXCLUDED.title,
                                   description = EXCLUDED.description,
                                   order_index = EXCLUDED.order_index,
                                   planning_status = EXCLUDED.planning_status,
                                   planning_source = EXCLUDED.planning_source,
                                   chapter_start = EXCLUDED.chapter_start,
                                   chapter_end = EXCLUDED.chapter_end,
                                   chapter_count = EXCLUDED.chapter_count,
                                   suggested_chapter_count = EXCLUDED.suggested_chapter_count,
                                   content = EXCLUDED.content,
                                   outline = EXCLUDED.outline,
                                   word_count = EXCLUDED.word_count,
                                   status = EXCLUDED.status,
                                   themes = EXCLUDED.themes,
                                   key_events = EXCLUDED.key_events,
                                   narrative_arc = EXCLUDED.narrative_arc,
                                   conflicts = EXCLUDED.conflicts,
                                   pov_character_id = EXCLUDED.pov_character_id,
                                   timeline_start = EXCLUDED.timeline_start,
                                   timeline_end = EXCLUDED.timeline_end,
                                   metadata = EXCLUDED.metadata,
                                   updated_at = EXCLUDED.updated_at""",
                            node.id, node.novel_id, node.parent_id, node.node_type.value,
                            node.number, node.title, node.description, node.order_index,
                            node.planning_status.value, node.planning_source.value,
                            node.chapter_start, node.chapter_end, node.chapter_count,
                            node.suggested_chapter_count,
                            node.content, node.outline, node.word_count, node.status,
                            json.dumps(node.themes, ensure_ascii=False),
                            json.dumps(node.key_events, ensure_ascii=False),
                            node.narrative_arc,
                            json.dumps(node.conflicts, ensure_ascii=False),
                            node.pov_character_id, node.timeline_start, node.timeline_end,
                            json.dumps(node.metadata, ensure_ascii=False),
                            node.created_at, node.updated_at,
                        )
                    except Exception as e:
                        if "foreign key" in str(e).lower() or "violates foreign key" in str(e).lower():
                            logger.warning(
                                "save_batch: novel %s FK 约束，跳过 story_node %s",
                                node.novel_id, node.id,
                            )
                            continue
                        raise
        return nodes

    async def get_by_id(self, node_id: str) -> Optional[StoryNode]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM story_nodes WHERE id = $1", node_id)
        return self._row_to_entity(row) if row else None

    async def get_by_novel(self, novel_id: str) -> List[StoryNode]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT * FROM story_nodes
                   WHERE novel_id = $1
                   ORDER BY order_index""",
                novel_id,
            )
        return [self._row_to_entity(r) for r in rows]

    async def get_tree(self, novel_id: str) -> StoryTree:
        nodes = await self.get_by_novel(novel_id)
        return StoryTree(novel_id=novel_id, nodes=nodes)

    async def get_children(self, parent_id: str) -> List[StoryNode]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT * FROM story_nodes
                   WHERE parent_id = $1
                   ORDER BY order_index""",
                parent_id,
            )
        return [self._row_to_entity(r) for r in rows]

    async def get_chapters_by_novel(self, novel_id: str) -> List[StoryNode]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT * FROM story_nodes
                   WHERE novel_id = $1 AND node_type = 'chapter'
                   ORDER BY order_index""",
                novel_id,
            )
        return [self._row_to_entity(r) for r in rows]

    async def delete(self, node_id: str) -> bool:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM story_nodes WHERE id = $1", node_id)
        # asyncpg execute returns "DELETE N" string
        affected = int(str(result).split()[-1]) if result else 0
        return affected > 0

    async def delete_by_novel(self, novel_id: str) -> int:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                "DELETE FROM story_nodes WHERE novel_id = $1", novel_id)
        return int(str(result).split()[-1]) if result else 0

    async def apply_merge_plan(
        self,
        creates: List[dict],
        updates: List[dict],
        deletes: List[str],
    ) -> None:
        """应用宏观规划合并计划（事务）"""
        pool = await self._get_pool()
        now = self._now()
        async with pool.acquire() as conn:
            async with conn.transaction():
                # 1. 批量删除
                if deletes:
                    await conn.execute(
                        f"DELETE FROM story_nodes WHERE id = ANY($1::text[])",
                        deletes,
                    )

                # 2. 批量更新
                if updates:
                    for u in updates:
                        await conn.execute(
                            """UPDATE story_nodes
                               SET title=$1, description=$2, order_index=$3, updated_at=$4
                               WHERE id=$5""",
                            u["title"],
                            u.get("description", ""),
                            u["order_index"],
                            now,
                            u["id"],
                        )

                # 3. 批量插入
                if creates:
                    for c in creates:
                        await conn.execute(
                            """INSERT INTO story_nodes (
                                   id, novel_id, parent_id, node_type, number, title, description, order_index,
                                   planning_status, planning_source,
                                   chapter_start, chapter_end, chapter_count, suggested_chapter_count,
                                   content, outline, word_count, status,
                                   themes, key_events, narrative_arc, conflicts,
                                   pov_character_id, timeline_start, timeline_end,
                                   metadata, created_at, updated_at)
                               VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,
                                       $19,$20,$21,$22,$23,$24,$25,$26::jsonb,$27,$28)""",
                            c["id"], c["novel_id"], c.get("parent_id"),
                            c["node_type"], c.get("number", 0), c["title"],
                            c.get("description", ""), c["order_index"],
                            c.get("planning_status", "ai_generated"),
                            c.get("planning_source", "ai_macro"),
                            c.get("chapter_start"), c.get("chapter_end"),
                            c.get("chapter_count"), c.get("suggested_chapter_count"),
                            c.get("content"), c.get("outline"),
                            c.get("word_count", 0), c.get("status", "draft"),
                            json.dumps(c.get("themes", []), ensure_ascii=False),
                            json.dumps(c.get("key_events", []), ensure_ascii=False),
                            c.get("narrative_arc"),
                            json.dumps(c.get("conflicts", []), ensure_ascii=False),
                            c.get("pov_character_id"),
                            c.get("timeline_start"), c.get("timeline_end"),
                            json.dumps(c.get("metadata", {}), ensure_ascii=False),
                            now, now,
                        )

    async def update_chapter_ranges(self, novel_id: str) -> None:
        """根据子节点的 chapter_start/chapter_end 更新父节点章节范围"""
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT id, parent_id, chapter_start, chapter_end, node_type
                   FROM story_nodes WHERE novel_id = $1
                   ORDER BY order_index""",
                novel_id,
            )

            # 按 parent_id 分组
            nodes_by_parent: dict = {}
            for row in rows:
                pid = row["parent_id"]
                if pid not in nodes_by_parent:
                    nodes_by_parent[pid] = []
                nodes_by_parent[pid].append(row)

            now = self._now()
            async with conn.transaction():
                for parent_id, children in nodes_by_parent.items():
                    if not children:
                        continue
                    starts = [r["chapter_start"] for r in children if r["chapter_start"] is not None]
                    ends = [r["chapter_end"] for r in children if r["chapter_end"] is not None]
                    if starts and ends:
                        new_start = min(starts)
                        new_end = max(ends)
                        await conn.execute(
                            """UPDATE story_nodes
                               SET chapter_start=$1, chapter_end=$2, updated_at=$3
                               WHERE id=$4""",
                            new_start, new_end, now, parent_id,
                        )

    async def bulk_replace_text(
        self, novel_id: str, old_name: str, new_name: str
    ) -> int:
        """将 story_nodes 中 title / description / outline 字段里的 old_name 替换为 new_name。

        用于 Bible 改名后同步刷新结构大纲文本。
        PostgreSQL 的 replace() 和 POSITION() 语义与 SQLite 的 replace()/instr() 等价。
        """
        if not old_name or old_name == new_name:
            return 0
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            result = await conn.execute(
                """UPDATE story_nodes SET
                       title       = replace(title,       $1, $2),
                       description = replace(description, $1, $2),
                       outline     = replace(outline,     $1, $2)
                   WHERE novel_id = $3
                     AND (POSITION($1 IN title)       > 0
                       OR POSITION($1 IN description) > 0
                       OR POSITION($1 IN outline)     > 0)""",
                old_name, new_name, novel_id,
            )
        return int(str(result).split()[-1]) if result else 0

    # ── sync 兼容包装（供非 async 调用链使用）────────────────────────────
    # 注意：这些是 bridge 方法，仅在 SQLite 路径使用。
    # PG 路径应直接使用 async 方法。
