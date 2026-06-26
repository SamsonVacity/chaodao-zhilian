"""PostgreSQL 情节弧仓储。

多用户改造：PlotArc 实体 + plot_points 子表持久化。
Domain 扩展字段（interpolation/step_phases）存于 extensions JSONB。
"""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone
from typing import Optional

from domain.novel.entities.plot_arc import PlotArc
from domain.novel.repositories.plot_arc_repository import PlotArcRepository
from domain.novel.value_objects.novel_id import NovelId
from domain.novel.value_objects.plot_point import PlotPoint, PlotPointType
from domain.novel.value_objects.tension_level import TensionLevel

logger = logging.getLogger(__name__)

DEFAULT_SLUG = "default"


class PgPlotArcRepository(PlotArcRepository):
    """PostgreSQL 情节弧仓储"""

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

    # ── extensions helpers ────────────────────────────────────────────────

    def _extensions_from_plot_arc(self, pa: PlotArc) -> dict:
        return {
            "interpolation": pa.interpolation or "smoothstep",
            "step_phases": pa.step_phases,
        }

    # ── plot_points helpers ───────────────────────────────────────────────

    async def _load_key_points(self, arc_id: str) -> list:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT chapter_number, point_type, description, tension
                   FROM plot_points
                   WHERE plot_arc_id = $1
                   ORDER BY sort_order, chapter_number""",
                arc_id,
            )
        return [
            PlotPoint(
                chapter_number=r["chapter_number"],
                point_type=PlotPointType(r["point_type"]),
                description=r["description"],
                tension=TensionLevel(int(r["tension"])),
            )
            for r in rows
        ]

    async def _row_to_plot_arc(self, row, novel_id: NovelId) -> PlotArc:
        arc_id = row["id"]
        key_points = await self._load_key_points(arc_id)
        slug = row.get("slug") or DEFAULT_SLUG
        display_name = row.get("display_name") or ""
        ext = row.get("extensions")
        if isinstance(ext, str):
            try:
                ext = json.loads(ext)
            except json.JSONDecodeError:
                ext = {}
        ext = ext or {}
        return PlotArc(
            id=arc_id,
            novel_id=novel_id,
            key_points=key_points,
            slug=slug,
            display_name=display_name,
            interpolation=ext.get("interpolation", "smoothstep"),
            step_phases=ext.get("step_phases"),
        )

    # ── 接口方法 ──────────────────────────────────────────────────────────

    async def save(self, plot_arc: PlotArc) -> None:
        now = self._now()
        slug = plot_arc.slug or DEFAULT_SLUG
        extensions = json.dumps(
            self._extensions_from_plot_arc(plot_arc), ensure_ascii=False)
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            async with conn.transaction():
                # DELETE + INSERT 策略（与 SQLite 保持一致）
                await conn.execute(
                    "DELETE FROM plot_arcs WHERE novel_id = $1 AND slug = $2",
                    plot_arc.novel_id.value, slug,
                )
                await conn.execute(
                    """INSERT INTO plot_arcs (
                           id, novel_id, slug, display_name, extensions, created_at, updated_at)
                       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)""",
                    plot_arc.id, plot_arc.novel_id.value, slug,
                    plot_arc.display_name or "", extensions, now, now,
                )
                # 重写 plot_points
                sorted_points = sorted(
                    plot_arc.key_points, key=lambda p: p.chapter_number)
                for i, point in enumerate(sorted_points):
                    pid = f"{plot_arc.id}-p-{point.chapter_number}"
                    await conn.execute(
                        """INSERT INTO plot_points
                           (id, plot_arc_id, sort_order, chapter_number,
                            point_type, description, tension)
                           VALUES ($1,$2,$3,$4,$5,$6,$7)""",
                        pid, plot_arc.id, i, point.chapter_number,
                        point.point_type.value, point.description,
                        point.tension.value,
                    )

    async def get_by_novel_id(self, novel_id: NovelId) -> Optional[PlotArc]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """SELECT * FROM plot_arcs
                   WHERE novel_id = $1 AND slug = $2""",
                novel_id.value, DEFAULT_SLUG,
            )
        if not row:
            return None
        return await self._row_to_plot_arc(row, novel_id)

    async def delete(self, novel_id: NovelId) -> None:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                """SELECT id FROM plot_arcs
                   WHERE novel_id = $1 AND slug = $2""",
                novel_id.value, DEFAULT_SLUG,
            )
            if not row:
                return
            arc_id = row["id"]
            async with conn.transaction():
                await conn.execute(
                    "DELETE FROM plot_points WHERE plot_arc_id = $1", arc_id)
                await conn.execute(
                    "DELETE FROM plot_arcs WHERE id = $1", arc_id)
