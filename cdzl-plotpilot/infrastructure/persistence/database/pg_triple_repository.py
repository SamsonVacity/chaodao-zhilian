"""PostgreSQL 三元组仓储（多用户改造）

管理 5 张 PG 表：
- triples (主表)
- triple_more_chapters (多对多关联章节)
- triple_tags (标签)
- triple_attr (扩展属性)
- triple_provenance (溯源)

与 SqliteKnowledgeRepository 解耦，直接操作 asyncpg。
所有方法为同步风格（使用同步连接池辅助函数），兼容现有调用方。
"""
from __future__ import annotations

import asyncio
import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Mapping, Optional

from domain.bible.triple import Triple, SourceType
from domain.knowledge.triple_provenance import TripleProvenanceRecord
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)

BIBLE_LOCATION_ATTR_KEY = "bible_location_id"
CONTAINMENT_PREDICATE = "位于"
BIBLE_ANCHOR_PREDICATE = "地图地点"


def _run_sync(coro):
    """在已有事件循环中运行协程，或创建临时事件循环。"""
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        loop = asyncio.new_event_loop()
        asyncio.set_event_loop(loop)
        return loop.run_until_complete(coro)
    # 如果在已有事件循环中，创建新线程事件循环
    import concurrent.futures
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as ex:
        fut = ex.submit(asyncio.run, coro)
        return fut.result()


def _persist_source_type(st: SourceType) -> str:
    if st == SourceType.MANUAL:
        return "manual"
    if st == SourceType.AI_GENERATED:
        return "ai_generated"
    if st == SourceType.BIBLE_GENERATED:
        return "bible_generated"
    if st in (SourceType.AUTO_INFERRED, SourceType.CHAPTER_INFERRED):
        return "chapter_inferred"
    return st.value


def _load_source_type(raw: Optional[str]) -> SourceType:
    if not raw:
        return SourceType.MANUAL
    if raw == "chapter_inferred":
        return SourceType.CHAPTER_INFERRED
    if raw == "bible_generated":
        return SourceType.BIBLE_GENERATED
    if raw == "auto_inferred":
        return SourceType.AUTO_INFERRED
    try:
        return SourceType(raw)
    except ValueError:
        return SourceType.MANUAL


def _row_to_triple(
    row: Mapping[str, Any],
    more: dict[str, list[int]],
    tags: dict[str, list[str]],
    attrs: dict[str, dict[str, str]],
) -> Triple:
    tid = row["id"]
    merged = dict(attrs.get(tid, {}))
    source_story_node_id = merged.pop("source_story_node_id", None)
    related_nodes_raw = merged.pop("related_story_nodes", None)
    object_type_stored = merged.pop("object_type", None)
    extra_related: list[str] = []
    if related_nodes_raw:
        extra_related = [s.strip() for s in str(related_nodes_raw).split(",") if s.strip()]

    related_chapters: list[str] = [str(n) for n in more.get(tid, [])]
    related_chapters.extend(extra_related)

    ch_num = row.get("chapter_number")
    source_chapter_id: Optional[str] = None
    if source_story_node_id:
        source_chapter_id = str(source_story_node_id)
    elif ch_num is not None:
        source_chapter_id = str(int(ch_num))

    fa = row.get("first_appearance")
    first_appearance: Optional[str] = str(fa) if fa is not None else None

    created = row.get("created_at")
    updated = row.get("updated_at")
    subject_type = row.get("entity_type") or "character"
    object_type = object_type_stored or subject_type

    return Triple(
        id=row["id"],
        novel_id=row["novel_id"],
        subject_type=subject_type,
        subject_id=row.get("subject_entity_id") or row.get("subject", ""),
        predicate=row.get("predicate", ""),
        object_type=object_type,
        object_id=row.get("object_entity_id") or row.get("object", ""),
        confidence=float(row.get("confidence") or 1.0),
        source_type=_load_source_type(row.get("source_type")),
        source_chapter_id=source_chapter_id,
        first_appearance=first_appearance,
        related_chapters=related_chapters,
        description=row.get("description", ""),
        tags=list(tags.get(tid, [])),
        attributes=merged,
        created_at=datetime.fromisoformat(str(created)) if isinstance(created, str) else datetime.now(),
        updated_at=datetime.fromisoformat(str(updated)) if isinstance(updated, str) else datetime.now(),
    )


def _triple_to_row_dict(triple: Triple) -> dict:
    """Triple → triples 表行字典（用于 pg INSERT/UPDATE）。"""
    chapter_num: Optional[int] = None
    if triple.source_chapter_id:
        sid = str(triple.source_chapter_id)
        if sid.isdigit():
            chapter_num = int(sid)

    attrs = dict(triple.attributes or {})
    subject_label = attrs.pop("subject_label", None)
    object_label = attrs.pop("object_label", None)
    subject_importance = attrs.pop("subject_importance", None)
    subject_location_type = attrs.pop("subject_location_type", None)

    subj_text = (subject_label or triple.subject_id or "").strip() or triple.subject_id
    obj_text = (object_label or triple.object_id or "").strip() or triple.object_id

    first_app: Optional[int] = None
    fa = triple.first_appearance
    if isinstance(fa, int):
        first_app = fa
    elif isinstance(fa, str) and fa.strip().isdigit():
        first_app = int(fa.strip())

    return {
        "id": triple.id,
        "novel_id": triple.novel_id,
        "subject": subj_text,
        "predicate": triple.predicate,
        "object": obj_text,
        "chapter_number": chapter_num,
        "note": "",
        "entity_type": triple.subject_type,
        "importance": subject_importance,
        "location_type": subject_location_type,
        "description": triple.description,
        "first_appearance": first_app,
        "confidence": triple.confidence,
        "source_type": _persist_source_type(triple.source_type),
        "subject_entity_id": triple.subject_id,
        "object_entity_id": triple.object_id,
    }


class PgTripleRepository:
    """PostgreSQL 三元组仓储

    直接操作 5 张 PG 表，与 SqliteKnowledgeRepository 解耦。
    提供同步和异步两套方法，兼容现有调用方。
    """

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    # ── 内部辅助 ───────────────────────────────────────────

    async def _get_side_data(self, novel_id: str):
        """获取三元组侧表数据（more_chapters, tags, attrs）。"""
        pool = await self._get_pool()

        more_rows = await pool.fetch(
            "SELECT triple_id, chapter_number FROM triple_more_chapters WHERE novel_id = $1",
            novel_id,
        )
        more: dict[str, list[int]] = {}
        for r in more_rows:
            more.setdefault(r["triple_id"], []).append(r["chapter_number"])

        tag_rows = await pool.fetch(
            "SELECT triple_id, tag FROM triple_tags WHERE triple_id IN (SELECT id FROM triples WHERE novel_id = $1)",
            novel_id,
        )
        tags: dict[str, list[str]] = {}
        for r in tag_rows:
            tags.setdefault(r["triple_id"], []).append(r["tag"])

        attr_rows = await pool.fetch(
            "SELECT triple_id, attr_key, attr_value FROM triple_attr WHERE triple_id IN (SELECT id FROM triples WHERE novel_id = $1)",
            novel_id,
        )
        attrs: dict[str, dict[str, str]] = {}
        for r in attr_rows:
            attrs.setdefault(r["triple_id"], {})[r["attr_key"]] = r["attr_value"]

        return more, tags, attrs

    async def _save_side_data(self, novel_id: str, triple_id: str,
                               tags_data: list[str], attrs_data: dict[str, Any],
                               related_ints: list[int]):
        """保存三元组侧表数据。"""
        pool = await self._get_pool()

        # 清除旧数据
        await pool.execute("DELETE FROM triple_more_chapters WHERE triple_id = $1", triple_id)
        await pool.execute("DELETE FROM triple_tags WHERE triple_id = $1", triple_id)
        await pool.execute("DELETE FROM triple_attr WHERE triple_id = $1", triple_id)

        # 插入 more_chapters
        for cn in related_ints:
            await pool.execute(
                "INSERT INTO triple_more_chapters (triple_id, novel_id, chapter_number) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING",
                triple_id, novel_id, cn,
            )

        # 插入 tags
        for tag in tags_data:
            await pool.execute(
                "INSERT INTO triple_tags (triple_id, tag) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                triple_id, tag,
            )

        # 插入 attrs
        for k, v in attrs_data.items():
            if not k or not v:
                continue
            await pool.execute(
                "INSERT INTO triple_attr (triple_id, attr_key, attr_value) VALUES ($1, $2, $3) ON CONFLICT (triple_id, attr_key) DO UPDATE SET attr_value = $3",
                triple_id, k, str(v),
            )

    # ── 同步方法（兼容旧调用方）──────────────────────────

    def persist_triple_sync(self, novel_id: str, triple: Triple) -> None:
        _run_sync(self._persist_triple_async(novel_id, triple))

    async def _persist_triple_async(self, novel_id: str, triple: Triple) -> None:
        pool = await self._get_pool()
        d = _triple_to_row_dict(triple)
        await pool.execute(
            """
            INSERT INTO triples (id, novel_id, subject, predicate, object, chapter_number,
                note, entity_type, importance, location_type, description,
                first_appearance, confidence, source_type, subject_entity_id, object_entity_id)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
            ON CONFLICT (id) DO UPDATE SET
                subject=$3, predicate=$4, object=$5, chapter_number=$6,
                entity_type=$8, importance=$9, description=$11,
                first_appearance=$12, confidence=$13, source_type=$14,
                subject_entity_id=$15, object_entity_id=$16, updated_at=NOW()
            """,
            d["id"], d["novel_id"], d["subject"], d["predicate"], d["object"],
            d["chapter_number"], d["note"], d["entity_type"], d["importance"],
            d["location_type"], d["description"], d["first_appearance"],
            d["confidence"], d["source_type"], d["subject_entity_id"], d["object_entity_id"],
        )
        related_ints: list[int] = []
        for x in triple.related_chapters or []:
            try:
                related_ints.append(int(x))
            except (TypeError, ValueError):
                pass
        await self._save_side_data(
            novel_id, triple.id,
            list(triple.tags or []),
            dict(triple.attributes or {}),
            related_ints,
        )

    def delete_triple_sync(self, triple_id: str) -> bool:
        return _run_sync(self._delete_async(triple_id))

    async def _delete_async(self, triple_id: str) -> bool:
        pool = await self._get_pool()
        result = await pool.execute("DELETE FROM triples WHERE id = $1", triple_id)
        cnt = int(result.split()[-1]) if result else 0
        return cnt > 0

    def get_starred_triple_ids_sync(self, novel_id: str) -> List[str]:
        return _run_sync(self._get_starred_async(novel_id))

    async def _get_starred_async(self, novel_id: str) -> List[str]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            "SELECT id FROM triples WHERE novel_id = $1 AND COALESCE(is_starred, 0) = 1",
            novel_id,
        )
        return [r["id"] for r in rows]

    def star_triple_sync(self, triple_id: str, starred: bool) -> bool:
        return _run_sync(self._star_async(triple_id, starred))

    async def _star_async(self, triple_id: str, starred: bool) -> bool:
        pool = await self._get_pool()
        result = await pool.execute(
            "UPDATE triples SET is_starred = $1 WHERE id = $2",
            1 if starred else 0, triple_id,
        )
        cnt = int(result.split()[-1]) if result else 0
        return cnt > 0

    def get_by_novel_sync(self, novel_id: str) -> List[Triple]:
        return _run_sync(self.get_by_novel(novel_id))

    def get_by_entity_ids_sync(self, novel_id: str, entity_ids: List[str]) -> List[Triple]:
        return _run_sync(self._get_by_entity_ids_async(novel_id, entity_ids))

    async def _get_by_entity_ids_async(self, novel_id: str, entity_ids: List[str]) -> List[Triple]:
        if not entity_ids:
            return []
        pool = await self._get_pool()
        placeholders = ",".join(f"${i+2}" for i in range(len(entity_ids)))
        rows = await pool.fetch(
            f"""
            SELECT * FROM triples
            WHERE novel_id = $1
              AND (
                COALESCE(subject_entity_id, subject) IN ({placeholders})
                OR COALESCE(object_entity_id, object) IN ({placeholders})
              )
            ORDER BY confidence DESC, created_at DESC
            """,
            novel_id, *entity_ids, *entity_ids,
        )
        more, tags, attrs = await self._get_side_data(novel_id)
        return [_row_to_triple(dict(r), more, tags, attrs) for r in rows]

    def search_by_predicate_sync(
        self, novel_id: str, predicates: List[str],
        subject_ids: Optional[List[str]] = None, limit: int = 50,
    ) -> List[Triple]:
        return _run_sync(self._search_by_predicate_async(novel_id, predicates, subject_ids, limit))

    async def _search_by_predicate_async(
        self, novel_id: str, predicates: List[str],
        subject_ids: Optional[List[str]], limit: int,
    ) -> List[Triple]:
        if not predicates:
            return []
        pool = await self._get_pool()
        idx = 2
        pred_placeholders = ",".join(f"${idx + i}" for i in range(len(predicates)))
        subj_clause = ""
        params: list = [novel_id, *predicates]
        idx += len(predicates)
        if subject_ids:
            s_phs = ",".join(f"${idx + i}" for i in range(len(subject_ids)))
            subj_clause = f"AND COALESCE(subject_entity_id, subject) IN ({s_phs})"
            params.extend(subject_ids)
            idx += len(subject_ids)
        params.append(limit)

        rows = await pool.fetch(
            f"""
            SELECT * FROM triples
            WHERE novel_id = $1
              AND predicate IN ({pred_placeholders})
              {subj_clause}
            ORDER BY confidence DESC, created_at DESC
            LIMIT ${idx}
            """,
            *params,
        )
        more, tags, attrs = await self._get_side_data(novel_id)
        return [_row_to_triple(dict(r), more, tags, attrs) for r in rows]

    def get_recent_triples_sync(
        self, novel_id: str, chapter_number: int,
        chapter_range: int = 5, limit: int = 20,
    ) -> List[Triple]:
        return _run_sync(self._get_recent_async(novel_id, chapter_number, chapter_range, limit))

    async def _get_recent_async(
        self, novel_id: str, chapter_number: int,
        chapter_range: int, limit: int,
    ) -> List[Triple]:
        min_ch = max(1, chapter_number - chapter_range)
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT * FROM triples
            WHERE novel_id = $1
              AND chapter_number IS NOT NULL
              AND chapter_number >= $2
              AND chapter_number <= $3
            ORDER BY chapter_number DESC, created_at DESC
            LIMIT $4
            """,
            novel_id, min_ch, chapter_number, limit,
        )
        more, tags, attrs = await self._get_side_data(novel_id)
        return [_row_to_triple(dict(r), more, tags, attrs) for r in rows]

    def get_containment_meta_by_bible_location_id(
        self, novel_id: str, bible_location_id: str,
    ) -> Optional[dict]:
        return _run_sync(self._get_containment_async(novel_id, bible_location_id))

    async def _get_containment_async(
        self, novel_id: str, bible_location_id: str,
    ) -> Optional[dict]:
        pool = await self._get_pool()
        row = await pool.fetchrow(
            """
            SELECT t.id, t.source_type
            FROM triples t
            INNER JOIN triple_attr a ON a.triple_id = t.id AND a.attr_key = $1
            WHERE t.novel_id = $2 AND t.predicate = $3 AND a.attr_value = $4
            LIMIT 1
            """,
            BIBLE_LOCATION_ATTR_KEY, novel_id, CONTAINMENT_PREDICATE, bible_location_id,
        )
        return dict(row) if row else None

    def list_bible_generated_containment_with_location_ids(
        self, novel_id: str,
    ) -> List[dict]:
        return _run_sync(self._list_containment_async(novel_id))

    async def _list_containment_async(self, novel_id: str) -> List[dict]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT DISTINCT t.id, a.attr_value AS bible_location_id
            FROM triples t
            INNER JOIN triple_attr a ON a.triple_id = t.id AND a.attr_key = $1
            WHERE t.novel_id = $2 AND t.predicate = $3 AND t.source_type = 'bible_generated'
            """,
            BIBLE_LOCATION_ATTR_KEY, novel_id, CONTAINMENT_PREDICATE,
        )
        return [dict(r) for r in rows]

    def list_bible_generated_anchor_with_location_ids(
        self, novel_id: str,
    ) -> List[dict]:
        return _run_sync(self._list_anchor_async(novel_id))

    async def _list_anchor_async(self, novel_id: str) -> List[dict]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT DISTINCT t.id, a.attr_value AS bible_location_id
            FROM triples t
            INNER JOIN triple_attr a ON a.triple_id = t.id AND a.attr_key = $1
            WHERE t.novel_id = $2 AND t.predicate = $3 AND t.source_type = 'bible_generated'
            """,
            BIBLE_LOCATION_ATTR_KEY, novel_id, BIBLE_ANCHOR_PREDICATE,
        )
        return [dict(r) for r in rows]

    # ── 异步方法 ───────────────────────────────────────────

    async def save(self, triple: Triple) -> Triple:
        await self._persist_triple_async(triple.novel_id, triple)
        return triple

    async def save_with_provenance(
        self, triple: Triple, records: List[TripleProvenanceRecord],
    ) -> Triple:
        await self._persist_triple_async(triple.novel_id, triple)
        pool = await self._get_pool()
        for p in records:
            d = p.to_row_dict(triple.novel_id, triple.id, f"tp-{uuid.uuid4().hex}")
            await pool.execute(
                """
                INSERT INTO triple_provenance (id, triple_id, novel_id, story_node_id,
                    chapter_element_id, rule_id, role)
                VALUES ($1,$2,$3,$4,$5,$6,$7)
                ON CONFLICT DO NOTHING
                """,
                d.get("id"), d.get("triple_id"), d.get("novel_id"),
                d.get("story_node_id"), d.get("chapter_element_id"),
                d.get("rule_id"), d.get("role", "primary"),
            )
        return triple

    async def append_provenance_for_triple(
        self, triple: Triple, records: List[TripleProvenanceRecord],
    ) -> None:
        pool = await self._get_pool()
        for p in records:
            d = p.to_row_dict(triple.novel_id, triple.id, f"tp-{uuid.uuid4().hex}")
            await pool.execute(
                """
                INSERT INTO triple_provenance (id, triple_id, novel_id, story_node_id,
                    chapter_element_id, rule_id, role)
                VALUES ($1,$2,$3,$4,$5,$6,$7)
                ON CONFLICT DO NOTHING
                """,
                d.get("id"), d.get("triple_id"), d.get("novel_id"),
                d.get("story_node_id"), d.get("chapter_element_id"),
                d.get("rule_id"), d.get("role", "primary"),
            )

    async def update(self, triple: Triple) -> Triple:
        triple.updated_at = datetime.now()
        await self._persist_triple_async(triple.novel_id, triple)
        return triple

    async def save_batch(self, triples: List[Triple], batch_size: int = 50) -> List[Triple]:
        total = len(triples)
        if total == 0:
            return triples
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                for i in range(0, total, batch_size):
                    batch = triples[i:i + batch_size]
                    for t in batch:
                        d = _triple_to_row_dict(t)
                        await conn.execute(
                            """
                            INSERT INTO triples (id, novel_id, subject, predicate, object,
                                chapter_number, note, entity_type, importance, location_type,
                                description, first_appearance, confidence, source_type,
                                subject_entity_id, object_entity_id)
                            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
                            ON CONFLICT (id) DO UPDATE SET
                                subject=$3, predicate=$4, object=$5, chapter_number=$6,
                                entity_type=$8, importance=$9, description=$11,
                                first_appearance=$12, confidence=$13, source_type=$14,
                                subject_entity_id=$15, object_entity_id=$16, updated_at=NOW()
                            """,
                            d["id"], d["novel_id"], d["subject"], d["predicate"], d["object"],
                            d["chapter_number"], d["note"], d["entity_type"], d["importance"],
                            d["location_type"], d["description"], d["first_appearance"],
                            d["confidence"], d["source_type"], d["subject_entity_id"],
                            d["object_entity_id"],
                        )
                    if i + batch_size < total:
                        await asyncio.sleep(0.001)
        return triples

    async def get_by_id(self, triple_id: str) -> Optional[Triple]:
        pool = await self._get_pool()
        row = await pool.fetchrow("SELECT * FROM triples WHERE id = $1", triple_id)
        if not row:
            return None
        novel_id = row["novel_id"]
        more, tags, attrs = await self._get_side_data(novel_id)
        return _row_to_triple(dict(row), more, tags, attrs)

    async def get_by_novel(self, novel_id: str) -> List[Triple]:
        pool = await self._get_pool()
        more, tags, attrs = await self._get_side_data(novel_id)
        rows = await pool.fetch(
            "SELECT * FROM triples WHERE novel_id = $1 ORDER BY created_at DESC",
            novel_id,
        )
        return [_row_to_triple(dict(r), more, tags, attrs) for r in rows]

    async def find_by_relation(
        self, novel_id: str, subject_type: str, subject_id: str,
        predicate: str, object_type: str, object_id: str,
    ) -> Optional[Triple]:
        pool = await self._get_pool()
        row = await pool.fetchrow(
            """
            SELECT * FROM triples
            WHERE novel_id = $1
              AND predicate = $2
              AND COALESCE(subject_entity_id, subject) = $3
              AND COALESCE(object_entity_id, object) = $4
            """,
            novel_id, predicate, subject_id, object_id,
        )
        if not row:
            return None
        more, tags, attrs = await self._get_side_data(novel_id)
        t = _row_to_triple(dict(row), more, tags, attrs)
        if t.subject_type != subject_type or t.object_type != object_type:
            return None
        return t

    async def get_by_source_type(
        self, novel_id: str, source_type: SourceType, min_confidence: float = 0.0,
    ) -> List[Triple]:
        persisted = _persist_source_type(source_type)
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT * FROM triples
            WHERE novel_id = $1 AND source_type = $2 AND COALESCE(confidence, 0) >= $3
            ORDER BY confidence DESC, created_at DESC
            """,
            novel_id, persisted, min_confidence,
        )
        more, tags, attrs = await self._get_side_data(novel_id)
        return [_row_to_triple(dict(r), more, tags, attrs) for r in rows]

    async def get_by_chapter(self, chapter_id: str) -> List[Triple]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT DISTINCT t.* FROM triples t
            LEFT JOIN triple_attr a
              ON a.triple_id = t.id AND a.attr_key = 'source_story_node_id'
            WHERE a.attr_value = $1
               OR CAST(t.chapter_number AS TEXT) = $1
            ORDER BY t.created_at DESC
            """,
            chapter_id,
        )
        if not rows:
            return []
        novel_ids = {r["novel_id"] for r in rows}
        out: List[Triple] = []
        for nid in novel_ids:
            more, tags, attrs = await self._get_side_data(nid)
            for r in rows:
                if r["novel_id"] == nid:
                    out.append(_row_to_triple(dict(r), more, tags, attrs))
        return out

    async def get_by_subject(
        self, novel_id: str, subject_type: str, subject_id: str,
    ) -> List[Triple]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT * FROM triples
            WHERE novel_id = $1 AND COALESCE(subject_entity_id, subject) = $2
            ORDER BY created_at DESC
            """,
            novel_id, subject_id,
        )
        if not novel_id:
            return []
        more, tags, attrs = await self._get_side_data(novel_id)
        out: List[Triple] = []
        for row in rows:
            t = _row_to_triple(dict(row), more, tags, attrs)
            if t.subject_type == subject_type:
                out.append(t)
        return out

    async def get_by_object(
        self, novel_id: str, object_type: str, object_id: str,
    ) -> List[Triple]:
        pool = await self._get_pool()
        rows = await pool.fetch(
            """
            SELECT * FROM triples
            WHERE novel_id = $1 AND COALESCE(object_entity_id, object) = $2
            ORDER BY created_at DESC
            """,
            novel_id, object_id,
        )
        if not novel_id:
            return []
        more, tags, attrs = await self._get_side_data(novel_id)
        out: List[Triple] = []
        for row in rows:
            t = _row_to_triple(dict(row), more, tags, attrs)
            if t.object_type == object_type:
                out.append(t)
        return out

    async def delete(self, triple_id: str) -> bool:
        return await self._delete_async(triple_id)

    async def delete_by_novel(self, novel_id: str) -> int:
        pool = await self._get_pool()
        result = await pool.execute("DELETE FROM triples WHERE novel_id = $1", novel_id)
        cnt = int(result.split()[-1]) if result else 0
        return cnt
