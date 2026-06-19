"""
故事结构节点 Repository（PostgreSQL）
"""

import json
import logging
from typing import List, Optional, Union
from datetime import datetime

logger = logging.getLogger(__name__)

from domain.structure.story_node import StoryNode, NodeType, StoryTree, PlanningStatus, PlanningSource


class StoryNodeRepository:
    """故事结构节点仓储（PostgreSQL）

    接受 DatabaseConnection 实例或 db_path 字符串（兼容旧接口，实际走 PG 连接池）。
    """

    def __init__(self, db: Union[str, "DatabaseConnection"] = None):
        # 延迟导入避免循环引用
        from infrastructure.persistence.database.connection import DatabaseConnection, get_database

        if isinstance(db, DatabaseConnection):
            self._db = db
        elif isinstance(db, str):
            self._db = get_database(db)
        elif db is None:
            self._db = get_database()
        else:
            self._db = get_database(str(db))

    def save_sync(self, node: StoryNode) -> StoryNode:
        """同步保存（供 NovelService 等非 async 调用链使用）。"""
        self._db.execute(
            """
                INSERT INTO story_nodes (
                    id, novel_id, parent_id, node_type, number, title, description, order_index,
                    planning_status, planning_source,
                    chapter_start, chapter_end, chapter_count, suggested_chapter_count,
                    content, outline, word_count, status,
                    themes, key_events, narrative_arc, conflicts,
                    pov_character_id, timeline_start, timeline_end,
                    metadata, created_at, updated_at
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                node.id,
                node.novel_id,
                node.parent_id,
                node.node_type.value,
                node.number,
                node.title,
                node.description,
                node.order_index,
                node.planning_status.value,
                node.planning_source.value,
                node.chapter_start,
                node.chapter_end,
                node.chapter_count,
                node.suggested_chapter_count,
                node.content,
                node.outline,
                node.word_count,
                node.status,
                json.dumps(node.themes),
                json.dumps(node.key_events),
                node.narrative_arc,
                json.dumps(node.conflicts),
                node.pov_character_id,
                node.timeline_start,
                node.timeline_end,
                json.dumps(node.metadata),
                node.created_at.isoformat(),
                node.updated_at.isoformat(),
            ),
        )
        return node

    async def save(self, node: StoryNode) -> StoryNode:
        """保存节点"""
        return self.save_sync(node)

    async def update(self, node: StoryNode) -> StoryNode:
        """更新节点"""
        node.updated_at = datetime.now()
        self._db.execute(
            """
                UPDATE story_nodes SET
                    parent_id = %s,
                    node_type = %s,
                    number = %s,
                    title = %s,
                    description = %s,
                    order_index = %s,
                    planning_status = %s,
                    planning_source = %s,
                    chapter_start = %s,
                    chapter_end = %s,
                    chapter_count = %s,
                    suggested_chapter_count = %s,
                    content = %s,
                    outline = %s,
                    word_count = %s,
                    status = %s,
                    themes = %s,
                    key_events = %s,
                    narrative_arc = %s,
                    conflicts = %s,
                    pov_character_id = %s,
                    timeline_start = %s,
                    timeline_end = %s,
                    metadata = %s,
                    updated_at = %s
                WHERE id = %s
            """,
            (
                node.parent_id,
                node.node_type.value,
                node.number,
                node.title,
                node.description,
                node.order_index,
                node.planning_status.value,
                node.planning_source.value,
                node.chapter_start,
                node.chapter_end,
                node.chapter_count,
                node.suggested_chapter_count,
                node.content,
                node.outline,
                node.word_count,
                node.status,
                json.dumps(node.themes),
                json.dumps(node.key_events),
                node.narrative_arc,
                json.dumps(node.conflicts),
                node.pov_character_id,
                node.timeline_start,
                node.timeline_end,
                json.dumps(node.metadata),
                node.updated_at.isoformat(),
                node.id,
            ),
        )
        return node

    async def save_batch(self, nodes: List[StoryNode]) -> List[StoryNode]:
        """批量保存节点"""
        if not nodes:
            return nodes

        for node in nodes:
            try:
                self._db.execute(
                    """
                        INSERT INTO story_nodes (
                            id, novel_id, parent_id, node_type, number, title, description, order_index,
                            planning_status, planning_source,
                            chapter_start, chapter_end, chapter_count, suggested_chapter_count,
                            content, outline, word_count, status,
                            themes, key_events, narrative_arc, conflicts,
                            pov_character_id, timeline_start, timeline_end,
                            metadata, created_at, updated_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO UPDATE SET
                            novel_id = EXCLUDED.novel_id, parent_id = EXCLUDED.parent_id,
                            node_type = EXCLUDED.node_type, number = EXCLUDED.number,
                            title = EXCLUDED.title, description = EXCLUDED.description,
                            order_index = EXCLUDED.order_index,
                            planning_status = EXCLUDED.planning_status,
                            planning_source = EXCLUDED.planning_source,
                            chapter_start = EXCLUDED.chapter_start,
                            chapter_end = EXCLUDED.chapter_end,
                            chapter_count = EXCLUDED.chapter_count,
                            suggested_chapter_count = EXCLUDED.suggested_chapter_count,
                            content = EXCLUDED.content, outline = EXCLUDED.outline,
                            word_count = EXCLUDED.word_count, status = EXCLUDED.status,
                            themes = EXCLUDED.themes, key_events = EXCLUDED.key_events,
                            narrative_arc = EXCLUDED.narrative_arc,
                            conflicts = EXCLUDED.conflicts,
                            pov_character_id = EXCLUDED.pov_character_id,
                            timeline_start = EXCLUDED.timeline_start,
                            timeline_end = EXCLUDED.timeline_end,
                            metadata = EXCLUDED.metadata,
                            updated_at = EXCLUDED.updated_at
                    """,
                    (
                        node.id,
                        node.novel_id,
                        node.parent_id,
                        node.node_type.value,
                        node.number,
                        node.title,
                        node.description,
                        node.order_index,
                        node.planning_status.value,
                        node.planning_source.value,
                        node.chapter_start,
                        node.chapter_end,
                        node.chapter_count,
                        node.suggested_chapter_count,
                        node.content,
                        node.outline,
                        node.word_count,
                        node.status,
                        json.dumps(node.themes),
                        json.dumps(node.key_events),
                        node.narrative_arc,
                        json.dumps(node.conflicts),
                        node.pov_character_id,
                        node.timeline_start,
                        node.timeline_end,
                        json.dumps(node.metadata),
                        node.created_at.isoformat(),
                        node.updated_at.isoformat(),
                    ),
                )
            except Exception as e:
                if "foreign key" in str(e).lower():
                    if not self._novel_exists(node.novel_id):
                        logger.warning(
                            "save_batch: novel %s 已被删除，跳过 story_node %s 的写入",
                            node.novel_id, node.id,
                        )
                        continue
                raise
        return nodes

    def _novel_exists(self, novel_id: str) -> bool:
        row = self._db.fetch_one("SELECT 1 FROM novels WHERE id = %s", (novel_id,))
        return row is not None

    async def get_by_id(self, node_id: str) -> Optional[StoryNode]:
        """根据 ID 获取节点"""
        row = self._db.fetch_one("SELECT * FROM story_nodes WHERE id = %s", (node_id,))
        return self._row_to_entity(row) if row else None

    def get_by_novel_sync(self, novel_id: str) -> List[StoryNode]:
        """同步列出某小说的全部结构节点。"""
        rows = self._db.fetch_all(
            """
                SELECT * FROM story_nodes
                WHERE novel_id = %s
                ORDER BY order_index
            """,
            (novel_id,),
        )
        return [self._row_to_entity(row) for row in rows]

    async def get_by_novel(self, novel_id: str) -> List[StoryNode]:
        """获取小说的所有节点"""
        return self.get_by_novel_sync(novel_id)

    def get_tree_sync(self, novel_id: str) -> StoryTree:
        """同步获取结构树（供 NovelService 使用）。"""
        return StoryTree(novel_id=novel_id, nodes=self.get_by_novel_sync(novel_id))

    async def get_tree(self, novel_id: str) -> StoryTree:
        """获取小说的结构树"""
        return self.get_tree_sync(novel_id)

    def get_children_sync(self, parent_id: str) -> List[StoryNode]:
        """同步获取子节点。"""
        rows = self._db.fetch_all(
            """
                SELECT * FROM story_nodes
                WHERE parent_id = %s
                ORDER BY order_index
            """,
            (parent_id,),
        )
        return [self._row_to_entity(row) for row in rows]

    async def get_children(self, parent_id: str) -> List[StoryNode]:
        """获取子节点"""
        return self.get_children_sync(parent_id)

    async def get_chapters_by_novel(self, novel_id: str) -> List[StoryNode]:
        """获取小说的所有章节"""
        rows = self._db.fetch_all(
            """
                SELECT * FROM story_nodes
                WHERE novel_id = %s AND node_type = 'chapter'
                ORDER BY order_index
            """,
            (novel_id,),
        )
        return [self._row_to_entity(row) for row in rows]

    async def delete(self, node_id: str) -> bool:
        """删除节点（级联删除子节点）"""
        cur = self._db.execute("DELETE FROM story_nodes WHERE id = %s", (node_id,))
        return getattr(cur, "rowcount", 0) > 0

    async def delete_by_novel(self, novel_id: str) -> int:
        """删除小说的所有节点"""
        cur = self._db.execute("DELETE FROM story_nodes WHERE novel_id = %s", (novel_id,))
        return int(getattr(cur, "rowcount", 0) or 0)

    async def apply_merge_plan(self, creates: List[dict], updates: List[dict], deletes: List[str]) -> None:
        """应用宏观规划合并计划（原子性事务）

        Args:
            creates: 需要创建的节点字典列表
            updates: 需要更新的节点字典列表
            deletes: 需要删除的节点 ID 列表
        """
        with self._db.transaction() as conn:
            cur = conn.cursor()

            # 1. 批量删除
            if deletes:
                placeholders = ",".join(["%s"] * len(deletes))
                cur.execute(f"DELETE FROM story_nodes WHERE id IN ({placeholders})", deletes)

            # 2. 批量更新（只更新 title, description, order_index）
            if updates:
                for u in updates:
                    cur.execute(
                        """
                            UPDATE story_nodes
                            SET title=%s, description=%s, order_index=%s, updated_at=%s
                            WHERE id=%s
                        """,
                        (
                            u['title'],
                            u.get('description', ''),
                            u['order_index'],
                            datetime.now().isoformat(),
                            u['id'],
                        ),
                    )

            # 3. 批量插入
            if creates:
                for c in creates:
                    cur.execute(
                        """
                            INSERT INTO story_nodes (
                                id, novel_id, parent_id, node_type, number, title, description, order_index,
                                planning_status, planning_source,
                                chapter_start, chapter_end, chapter_count, suggested_chapter_count,
                                content, outline, word_count, status,
                                themes, key_events, narrative_arc, conflicts,
                                pov_character_id, timeline_start, timeline_end,
                                metadata, created_at, updated_at
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (id) DO UPDATE SET
                                novel_id = EXCLUDED.novel_id, parent_id = EXCLUDED.parent_id,
                                node_type = EXCLUDED.node_type, number = EXCLUDED.number,
                                title = EXCLUDED.title, description = EXCLUDED.description,
                                order_index = EXCLUDED.order_index,
                                planning_status = EXCLUDED.planning_status,
                                planning_source = EXCLUDED.planning_source,
                                chapter_start = EXCLUDED.chapter_start,
                                chapter_end = EXCLUDED.chapter_end,
                                chapter_count = EXCLUDED.chapter_count,
                                suggested_chapter_count = EXCLUDED.suggested_chapter_count,
                                content = EXCLUDED.content, outline = EXCLUDED.outline,
                                word_count = EXCLUDED.word_count, status = EXCLUDED.status,
                                themes = EXCLUDED.themes, key_events = EXCLUDED.key_events,
                                narrative_arc = EXCLUDED.narrative_arc,
                                conflicts = EXCLUDED.conflicts,
                                pov_character_id = EXCLUDED.pov_character_id,
                                timeline_start = EXCLUDED.timeline_start,
                                timeline_end = EXCLUDED.timeline_end,
                                metadata = EXCLUDED.metadata,
                                updated_at = EXCLUDED.updated_at
                        """,
                        (
                            c['id'],
                            c['novel_id'],
                            c.get('parent_id'),
                            c['node_type'],
                            c.get('number', 0),
                            c['title'],
                            c.get('description', ''),
                            c['order_index'],
                            c.get('planning_status', 'ai_generated'),
                            c.get('planning_source', 'ai_macro'),
                            c.get('chapter_start'),
                            c.get('chapter_end'),
                            c.get('chapter_count'),
                            c.get('suggested_chapter_count'),
                            c.get('content'),
                            c.get('outline'),
                            c.get('word_count', 0),
                            c.get('status', 'draft'),
                            json.dumps(c.get('themes', [])),
                            json.dumps(c.get('key_events', [])),
                            c.get('narrative_arc'),
                            json.dumps(c.get('conflicts', [])),
                            c.get('pov_character_id'),
                            c.get('timeline_start'),
                            c.get('timeline_end'),
                            json.dumps(c.get('metadata', {})),
                            datetime.now().isoformat(),
                            datetime.now().isoformat(),
                        ),
                    )

    def _row_to_entity(self, row: dict) -> StoryNode:
        """将数据库行转换为实体"""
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

            created_at=datetime.fromisoformat(row["created_at"]),
            updated_at=datetime.fromisoformat(row["updated_at"]),
        )

    async def update_chapter_ranges(self, novel_id: str) -> None:
        """根据子节点的 chapter_start/chapter_end 更新父节点的章节范围"""
        with self._db.transaction() as conn:
            cur = conn.cursor()
            cur.execute(
                """
                    SELECT id, parent_id, chapter_start, chapter_end, node_type
                    FROM story_nodes WHERE novel_id = %s
                    ORDER BY order_index
                """,
                (novel_id,),
            )
            rows = cur.fetchall()

            nodes_by_parent = {}
            for row in rows:
                pid = row[1]
                if pid not in nodes_by_parent:
                    nodes_by_parent[pid] = []
                nodes_by_parent[pid].append(row)

            for parent_id, children in nodes_by_parent.items():
                if not children:
                    continue
                starts = [r[2] for r in children if r[2] is not None]
                ends = [r[3] for r in children if r[3] is not None]
                if starts and ends:
                    new_start = min(starts)
                    new_end = max(ends)
                    cur.execute(
                        """
                            UPDATE story_nodes
                            SET chapter_start = %s, chapter_end = %s, updated_at = %s
                            WHERE id = %s
                        """,
                        (new_start, new_end, datetime.now().isoformat(), parent_id),
                    )

    def bulk_replace_text_sync(
        self,
        novel_id: str,
        old_name: str,
        new_name: str,
    ) -> int:
        """将 story_nodes 中 title / description / outline 字段里的 old_name 替换为 new_name。

        用于 Bible 改名后同步刷新结构大纲文本，避免大纲里遗留旧名导致正文生成使用旧名。
        通过 PostgreSQL replace() 函数原地替换，不加载到 Python 层，效率高。

        Returns:
            受影响的行数。
        """
        if not old_name or old_name == new_name:
            return 0
        cur = self._db.execute(
            """
                UPDATE story_nodes
                SET
                    title       = replace(title,       %s, %s),
                    description = replace(description, %s, %s),
                    outline     = replace(outline,     %s, %s)
                WHERE novel_id = %s
                  AND (
                      position(%s in title) > 0
                   OR position(%s in description) > 0
                   OR position(%s in outline) > 0
                  )
            """,
            (
                old_name, new_name,
                old_name, new_name,
                old_name, new_name,
                novel_id,
                old_name, old_name, old_name,
            ),
        )
        return int(getattr(cur, "rowcount", 0) or 0)