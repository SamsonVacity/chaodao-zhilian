"""PostgreSQL Bible Repository 实现（多用户改造）

与 SqliteBibleRepository 接口对齐，底层使用 asyncpg。
Bible 拥有的 world/location/style/timeline 数据存储在 Bible 子表；
角色通过 unified_characters 读写（规范角色存储）。

核心差异：
1. SQL 占位符 ? → $1, $2, ...
2. datetime('now') → NOW()
3. JSON 字段使用 JSONB
"""
from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

from domain.bible.entities.bible import Bible
from domain.bible.repositories.bible_repository import BibleRepository
from domain.novel.value_objects.novel_id import NovelId
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


class PgBibleRepository(BibleRepository):
    """PostgreSQL Bible Repository 实现"""

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    # ── 辅助方法 ──────────────────────────────────────────────

    @staticmethod
    def _now():
        return datetime.utcnow()

    async def _clear_children(self, pool, novel_id: str) -> None:
        """清理所有 Bible 子表数据"""
        tables = [
            "bible_style_notes",
            "bible_timeline_notes",
            "bible_locations",
            "bible_world_settings",
        ]
        for table in tables:
            await pool.execute(
                f"DELETE FROM {table} WHERE novel_id = $1", novel_id
            )
        # 角色走 unified_characters（规范存储），一并清理
        await pool.execute(
            "DELETE FROM unified_characters WHERE novel_id = $1", novel_id
        )

    async def _save_unified_character(self, pool, novel_id: str, char, now: datetime) -> None:
        """将角色写入 unified_characters 表"""
        moral_taboos = json.dumps(
            getattr(char, "moral_taboos", []) or [],
            ensure_ascii=False,
        )
        active_wounds = json.dumps(
            getattr(char, "active_wounds", []) or [],
            ensure_ascii=False,
        )
        emotional_arc = json.dumps(
            getattr(char, "emotional_arc", []) or [],
            ensure_ascii=False,
        )

        sql = """
            INSERT INTO unified_characters (
                id, novel_id, name, description, public_profile, hidden_profile,
                reveal_chapter, gender, age, appearance, personality, background,
                core_motivation, inner_lack, role, faction_id,
                verbal_tic, idle_behavior, voice_style, sentence_pattern, speech_tempo,
                core_belief, moral_taboos_json, active_wounds_json,
                mental_state, mental_state_reason, emotional_arc_json,
                current_state_summary, last_updated_chapter,
                created_at, updated_at
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
                    $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31)
            ON CONFLICT (id) DO UPDATE SET
                name = EXCLUDED.name,
                description = EXCLUDED.description,
                public_profile = EXCLUDED.public_profile,
                hidden_profile = EXCLUDED.hidden_profile,
                reveal_chapter = EXCLUDED.reveal_chapter,
                gender = EXCLUDED.gender,
                age = EXCLUDED.age,
                appearance = EXCLUDED.appearance,
                personality = EXCLUDED.personality,
                background = EXCLUDED.background,
                core_motivation = EXCLUDED.core_motivation,
                inner_lack = EXCLUDED.inner_lack,
                role = EXCLUDED.role,
                faction_id = EXCLUDED.faction_id,
                verbal_tic = EXCLUDED.verbal_tic,
                idle_behavior = EXCLUDED.idle_behavior,
                voice_style = EXCLUDED.voice_style,
                sentence_pattern = EXCLUDED.sentence_pattern,
                speech_tempo = EXCLUDED.speech_tempo,
                core_belief = EXCLUDED.core_belief,
                moral_taboos_json = EXCLUDED.moral_taboos_json,
                active_wounds_json = EXCLUDED.active_wounds_json,
                mental_state = EXCLUDED.mental_state,
                mental_state_reason = EXCLUDED.mental_state_reason,
                emotional_arc_json = EXCLUDED.emotional_arc_json,
                current_state_summary = EXCLUDED.current_state_summary,
                last_updated_chapter = EXCLUDED.last_updated_chapter,
                updated_at = EXCLUDED.updated_at
        """
        await pool.execute(
            sql,
            getattr(char, "id", str(uuid.uuid4())),
            novel_id,
            char.name,
            getattr(char, "description", "") or "",
            getattr(char, "public_profile", "") or "",
            getattr(char, "hidden_profile", "") or "",
            getattr(char, "reveal_chapter", None),
            getattr(char, "gender", "") or "",
            getattr(char, "age", "") or "",
            getattr(char, "appearance", "") or "",
            getattr(char, "personality", "") or "",
            getattr(char, "background", "") or "",
            getattr(char, "core_motivation", "") or "",
            getattr(char, "inner_lack", "") or "",
            getattr(char, "role", "") or "",
            getattr(char, "faction_id", None),
            getattr(char, "verbal_tic", "") or "",
            getattr(char, "idle_behavior", "") or "",
            getattr(char, "voice_style", "") or "",
            getattr(char, "sentence_pattern", "") or "",
            getattr(char, "speech_tempo", "") or "",
            getattr(char, "core_belief", "") or "",
            moral_taboos,
            active_wounds,
            getattr(char, "mental_state", "NORMAL") or "NORMAL",
            getattr(char, "mental_state_reason", "") or "",
            emotional_arc,
            getattr(char, "current_state_summary", "") or "",
            getattr(char, "last_updated_chapter", 0),
            now,
            now,
        )

    # ── CRUD 方法 ──────────────────────────────────────────────

    async def save(self, bible: Bible) -> None:
        """保存 Bible 聚合（含角色/世界设定/地点/时间线）"""
        pool = await self._get_pool()
        novel_id = bible.novel_id.value
        now = self._now()

        # 1. Upsert bibles 主表
        await pool.execute(
            """
            INSERT INTO bibles (id, novel_id, schema_version, extensions, created_at, updated_at)
            VALUES ($1, $2, 1, $3, $4, $5)
            ON CONFLICT (id) DO UPDATE SET
                novel_id = EXCLUDED.novel_id,
                updated_at = EXCLUDED.updated_at
            """,
            bible.id, novel_id, "{}", now, now,
        )

        # 2. 清理子表
        await self._clear_children(pool, novel_id)

        # 3. 写入角色（unified_characters）
        for char in bible.characters:
            await self._save_unified_character(pool, novel_id, char, now)

        # 4. 世界设定
        for ws in bible.world_settings:
            await pool.execute(
                """
                INSERT INTO bible_world_settings
                (id, novel_id, name, description, setting_type, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7)
                """,
                (ws.id, novel_id, ws.name, ws.description or "",
                 ws.setting_type or "other", now, now),
            )

        # 5. 地点
        for loc in bible.locations:
            await pool.execute(
                """
                INSERT INTO bible_locations
                (id, novel_id, name, description, location_type, parent_id, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                ON CONFLICT (id) DO UPDATE SET
                    name = EXCLUDED.name,
                    description = EXCLUDED.description,
                    location_type = EXCLUDED.location_type,
                    parent_id = EXCLUDED.parent_id,
                    updated_at = EXCLUDED.updated_at
                """,
                (loc.id, novel_id, loc.name, loc.description or "",
                 loc.location_type or "other", getattr(loc, "parent_id", None),
                 now, now),
            )

        # 6. 时间线笔记
        for i, note in enumerate(bible.timeline_notes):
            await pool.execute(
                """
                INSERT INTO bible_timeline_notes
                (id, novel_id, event, time_point, description, sort_order, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                ON CONFLICT (id) DO UPDATE SET
                    event = EXCLUDED.event,
                    time_point = EXCLUDED.time_point,
                    description = EXCLUDED.description,
                    sort_order = EXCLUDED.sort_order,
                    updated_at = EXCLUDED.updated_at
                """,
                (getattr(note, "id", str(uuid.uuid4())), novel_id,
                 getattr(note, "event", ""), getattr(note, "time_point", ""),
                 getattr(note, "description", ""), i, now, now),
            )

        # 7. 风格笔记
        for note in bible.style_notes:
            await pool.execute(
                """
                INSERT INTO bible_style_notes
                (id, novel_id, category, content, created_at, updated_at)
                VALUES ($1, $2, $3, $4, $5, $6)
                ON CONFLICT (id) DO UPDATE SET
                    category = EXCLUDED.category,
                    content = EXCLUDED.content,
                    updated_at = EXCLUDED.updated_at
                """,
                (getattr(note, "id", str(uuid.uuid4())), novel_id,
                 getattr(note, "category", ""), getattr(note, "content", ""),
                 now, now),
            )

        logger.info("Saved bible: %s (novel: %s)", bible.id, novel_id)

    async def get_by_id(self, bible_id: str) -> Optional[Bible]:
        """根据 ID 获取 Bible"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT * FROM bibles WHERE id = $1", bible_id
        )
        if not row:
            return None
        return await self._row_to_bible(pool, row)

    async def get_by_novel_id(self, novel_id: NovelId) -> Optional[Bible]:
        """根据小说 ID 获取 Bible"""
        pool = await self._get_pool()
        nid = novel_id.value
        row = await pool.fetchrow(
            "SELECT * FROM bibles WHERE novel_id = $1", nid
        )
        if not row:
            return None
        return await self._row_to_bible(pool, row)

    async def delete(self, bible_id: str) -> None:
        """删除 Bible 及其所有子数据"""
        pool = await self._get_pool()
        # 先查 novel_id 以清理子表
        row = await pool.fetchrow(
            "SELECT novel_id FROM bibles WHERE id = $1", bible_id
        )
        if row:
            await self._clear_children(pool, row["novel_id"])
        await pool.execute("DELETE FROM bibles WHERE id = $1", bible_id)
        logger.info("Deleted bible: %s", bible_id)

    async def exists(self, bible_id: str) -> bool:
        """检查 Bible 是否存在"""
        pool = await self._get_pool()
        row = await pool.fetchrow(
            "SELECT 1 FROM bibles WHERE id = $1 LIMIT 1", bible_id
        )
        return row is not None

    # ── 行映射 ──────────────────────────────────────────────

    async def _row_to_bible(self, pool, row) -> Optional[Bible]:
        """将 PG 行转换为 Bible 聚合实体"""
        novel_id = NovelId(row["novel_id"])
        nid = novel_id.value

        # 加载角色
        char_rows = await pool.fetch(
            "SELECT * FROM unified_characters WHERE novel_id = $1", nid
        )
        characters = []
        for cr in char_rows:
            from domain.bible.entities.bible_character import BibleCharacter
            characters.append(BibleCharacter(
                id=cr["id"],
                name=cr["name"],
                description=cr.get("description", "") or "",
                public_profile=cr.get("public_profile", "") or "",
                hidden_profile=cr.get("hidden_profile", "") or "",
                reveal_chapter=cr.get("reveal_chapter"),
                gender=cr.get("gender", "") or "",
                age=cr.get("age", "") or "",
                appearance=cr.get("appearance", "") or "",
                personality=cr.get("personality", "") or "",
                background=cr.get("background", "") or "",
                core_motivation=cr.get("core_motivation", "") or "",
                inner_lack=cr.get("inner_lack", "") or "",
                role=cr.get("role", "") or "",
                faction_id=cr.get("faction_id"),
                verbal_tic=cr.get("verbal_tic", "") or "",
                idle_behavior=cr.get("idle_behavior", "") or "",
                voice_style=cr.get("voice_style", "") or "",
                sentence_pattern=cr.get("sentence_pattern", "") or "",
                speech_tempo=cr.get("speech_tempo", "") or "",
                core_belief=cr.get("core_belief", "") or "",
                moral_taboos=json.loads(cr.get("moral_taboos_json", "[]") or "[]"),
                active_wounds=json.loads(cr.get("active_wounds_json", "[]") or "[]"),
                mental_state=cr.get("mental_state", "NORMAL") or "NORMAL",
                mental_state_reason=cr.get("mental_state_reason", "") or "",
                emotional_arc=json.loads(cr.get("emotional_arc_json", "[]") or "[]"),
                current_state_summary=cr.get("current_state_summary", "") or "",
                last_updated_chapter=cr.get("last_updated_chapter", 0),
            ))

        # 加载世界设定
        ws_rows = await pool.fetch(
            "SELECT * FROM bible_world_settings WHERE novel_id = $1", nid
        )
        from domain.bible.entities.world_setting import WorldSetting
        world_settings = [
            WorldSetting(
                id=r["id"],
                name=r["name"],
                description=r.get("description", "") or "",
                setting_type=r.get("setting_type", "other") or "other",
            )
            for r in ws_rows
        ]

        # 加载地点
        loc_rows = await pool.fetch(
            "SELECT * FROM bible_locations WHERE novel_id = $1", nid
        )
        from domain.bible.entities.bible_location import BibleLocation
        locations = [
            BibleLocation(
                id=r["id"],
                name=r["name"],
                description=r.get("description", "") or "",
                location_type=r.get("location_type", "other") or "other",
                parent_id=r.get("parent_id"),
            )
            for r in loc_rows
        ]

        # 加载时间线笔记
        tl_rows = await pool.fetch(
            "SELECT * FROM bible_timeline_notes WHERE novel_id = $1 ORDER BY sort_order",
            nid,
        )
        from domain.bible.entities.timeline_note import TimelineNote
        timeline_notes = [
            TimelineNote(
                id=r["id"],
                event=r.get("event", "") or "",
                time_point=r.get("time_point", "") or "",
                description=r.get("description", "") or "",
                sort_order=r.get("sort_order", 0),
            )
            for r in tl_rows
        ]

        # 加载风格笔记
        st_rows = await pool.fetch(
            "SELECT * FROM bible_style_notes WHERE novel_id = $1", nid
        )
        from domain.bible.entities.style_note import StyleNote
        style_notes = [
            StyleNote(
                id=r["id"],
                category=r.get("category", "") or "",
                content=r.get("content", "") or "",
            )
            for r in st_rows
        ]

        extensions = row.get("extensions")
        if isinstance(extensions, str):
            extensions = json.loads(extensions)

        return Bible(
            id=row["id"],
            novel_id=novel_id,
            schema_version=row.get("schema_version", 1),
            extensions=extensions or {},
            characters=characters,
            world_settings=world_settings,
            locations=locations,
            timeline_notes=timeline_notes,
            style_notes=style_notes,
        )
