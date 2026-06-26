"""PostgreSQL 统一道具仓储（多用户改造）

PG unified_props 表结构与 SQLite 有差异：
- PG 列: id, novel_id, name, description, status, holder_id, history_json
- SQLite 代码使用: aliases_json, prop_category, lifecycle_state, introduced_chapter,
  resolved_chapter, holder_character_id, attributes_json

本仓储将 PG 列映射到 Prop 实体字段，额外数据存储在 history_json JSONB 中。
"""
import json
import logging
from typing import List, Optional

from domain.prop.entities.prop import Prop
from domain.prop.repositories.prop_repository import PropRepository
from domain.prop.value_objects.lifecycle_state import LifecycleState
from domain.prop.value_objects.prop_category import PropCategory
from domain.prop.value_objects.prop_id import PropId
from domain.shared.time_utils import utcnow_iso
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)

# PG 列: id, novel_id, name, description, status, holder_id, history_json
# 额外字段通过 history_json JSONB 存储


def _prop_to_extra(prop: Prop) -> dict:
    """提取超出 PG 模式的字段放入 history_json"""
    return {
        "aliases": prop.aliases,
        "category": prop.category.value if prop.category else "OTHER",
        "lifecycle_state": prop.lifecycle_state.value if prop.lifecycle_state else "DORMANT",
        "introduced_chapter": prop.introduced_chapter,
        "resolved_chapter": prop.resolved_chapter,
        "attributes": prop.attributes,
    }


def _row_to_prop(row: dict) -> Prop:
    history = {}
    history_raw = row.get("history_json")
    if history_raw:
        if isinstance(history_raw, dict):
            history = history_raw
        elif isinstance(history_raw, str):
            try:
                history = json.loads(history_raw)
            except (json.JSONDecodeError, TypeError):
                pass

    # category 映射：优先 history 中的 category，否则从 lifecycle_state 反推
    cat_raw = history.get("category", "OTHER")
    try:
        category = PropCategory(cat_raw)
    except ValueError:
        category = PropCategory.OTHER

    # lifecycle_state 映射：优先 history 中的 lifecycle_state，其次 status 列
    ls_raw = history.get("lifecycle_state") or row.get("status", "DORMANT")
    try:
        lifecycle_state = LifecycleState(ls_raw)
    except ValueError:
        lifecycle_state = LifecycleState.DORMANT

    return Prop(
        id=PropId(row["id"]),
        novel_id=row["novel_id"],
        name=row["name"],
        description=row.get("description", ""),
        aliases=history.get("aliases", []),
        category=category,
        lifecycle_state=lifecycle_state,
        introduced_chapter=history.get("introduced_chapter"),
        resolved_chapter=history.get("resolved_chapter"),
        holder_character_id=row.get("holder_id"),
        attributes=history.get("attributes", {}),
        created_at=row.get("created_at", ""),
        updated_at=row.get("updated_at", ""),
    )


class PgUnifiedPropRepository(PropRepository):
    """PG 统一道具仓储"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def get(self, prop_id: PropId) -> Optional[Prop]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM unified_props WHERE id = $1", prop_id.value
            )
        return _row_to_prop(dict(row)) if row else None

    async def list_by_novel(self, novel_id: str) -> List[Prop]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM unified_props WHERE novel_id = $1 ORDER BY created_at ASC",
                novel_id,
            )
        return [_row_to_prop(dict(r)) for r in rows]

    async def list_active(self, novel_id: str, chapter: int) -> List[Prop]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """
                    SELECT * FROM unified_props
                    WHERE novel_id = $1
                      AND status NOT IN ('DORMANT', 'RESOLVED')
                      AND (
                        history_json->>'introduced_chapter' IS NULL
                        OR (history_json->>'introduced_chapter')::int <= $2
                      )
                      AND (
                        history_json->>'resolved_chapter' IS NULL
                        OR (history_json->>'resolved_chapter')::int > $2
                      )
                    ORDER BY name
                """,
                novel_id,
                chapter,
            )
        return [_row_to_prop(dict(r)) for r in rows]

    async def save(self, prop: Prop) -> None:
        pool = await self._get_pool()
        now = utcnow_iso()
        extra = _prop_to_extra(prop)
        extra_json = json.dumps(extra, ensure_ascii=False)
        lifecycle = prop.lifecycle_state.value if prop.lifecycle_state else "DORMANT"
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO unified_props (
                    id, novel_id, name, description, status, holder_id, history_json,
                    created_at, updated_at
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    description = EXCLUDED.description,
                    status = EXCLUDED.status,
                    holder_id = EXCLUDED.holder_id,
                    history_json = EXCLUDED.history_json,
                    updated_at = EXCLUDED.updated_at
                """,
                prop.id.value,
                prop.novel_id,
                prop.name,
                prop.description,
                lifecycle,
                prop.holder_character_id,
                extra_json,
                prop.created_at,
                now,
            )
        logger.debug("Saved prop %s in novel %s", prop.id, prop.novel_id)

    async def delete(self, prop_id: PropId) -> None:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM unified_props WHERE id = $1", prop_id.value
            )
