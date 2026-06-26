"""PostgreSQL 统一角色仓储（多用户改造）"""
import json
import logging
from typing import List, Optional

from domain.character.entities.character import Character
from domain.character.repositories.character_repository import CharacterRepository
from domain.character.value_objects.character_id import CharacterId
from domain.shared.time_utils import utcnow_iso
from infrastructure.persistence.database.pg_connection import get_pg_pool

logger = logging.getLogger(__name__)


def _row_to_character(row: dict) -> Character:
    return Character(
        id=CharacterId(row["id"]),
        novel_id=row["novel_id"],
        name=row["name"],
        description=row.get("description", ""),
        gender=row.get("gender", ""),
        age=row.get("age", ""),
        appearance=row.get("appearance", ""),
        personality=row.get("personality", ""),
        background=row.get("background", ""),
        core_motivation=row.get("core_motivation", ""),
        inner_lack=row.get("inner_lack", ""),
        public_profile=row.get("public_profile", ""),
        hidden_profile=row.get("hidden_profile", ""),
        reveal_chapter=row.get("reveal_chapter"),
        role=row.get("role", ""),
        faction_id=row.get("faction_id"),
        verbal_tic=row.get("verbal_tic", ""),
        idle_behavior=row.get("idle_behavior", ""),
        voice_style=row.get("voice_style", ""),
        sentence_pattern=row.get("sentence_pattern", ""),
        speech_tempo=row.get("speech_tempo", ""),
        core_belief=row.get("core_belief", ""),
        moral_taboos=_json_loads(row.get("moral_taboos_json"), []),
        active_wounds=_json_loads(row.get("active_wounds_json"), []),
        mental_state=row.get("mental_state", "NORMAL"),
        mental_state_reason=row.get("mental_state_reason", ""),
        emotional_arc=_json_loads(row.get("emotional_arc_json"), []),
        current_state_summary=row.get("current_state_summary", ""),
        last_updated_chapter=row.get("last_updated_chapter", 0),
        created_at=row.get("created_at", ""),
        updated_at=row.get("updated_at", ""),
    )


def _json_loads(raw, fallback):
    if raw is None:
        return fallback
    if isinstance(raw, (list, dict)):
        return raw  # JSONB 已经是 Python 对象
    try:
        return json.loads(raw)
    except (json.JSONDecodeError, TypeError):
        return fallback


class PgUnifiedCharacterRepository(CharacterRepository):
    """PG 统一角色仓储"""

    _TABLE = "unified_characters"

    def __init__(self, pool=None):
        self._pool = pool

    async def _get_pool(self):
        if self._pool is None:
            self._pool = await get_pg_pool()
        return self._pool

    async def get(self, character_id: CharacterId) -> Optional[Character]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow(
                "SELECT * FROM unified_characters WHERE id = $1",
                character_id.value,
            )
        return _row_to_character(dict(row)) if row else None

    async def list_by_novel(self, novel_id: str) -> List[Character]:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                "SELECT * FROM unified_characters WHERE novel_id = $1 ORDER BY name",
                novel_id,
            )
        return [_row_to_character(dict(r)) for r in rows]

    async def save(self, character: Character) -> None:
        pool = await self._get_pool()
        now = utcnow_iso()
        async with pool.acquire() as conn:
            await conn.execute(
                """INSERT INTO unified_characters (
                    id, novel_id, name, description, public_profile, hidden_profile,
                    reveal_chapter, gender, age, appearance, personality, background,
                    core_motivation, inner_lack, role, faction_id,
                    verbal_tic, idle_behavior, voice_style, sentence_pattern, speech_tempo,
                    core_belief, moral_taboos_json, active_wounds_json,
                    mental_state, mental_state_reason,
                    emotional_arc_json, current_state_summary, last_updated_chapter,
                    created_at, updated_at
                ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,
                          $15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,
                          $27,$28,$29,$30,$31)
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
                """,
                character.id.value,
                character.novel_id,
                character.name,
                character.description,
                character.public_profile,
                character.hidden_profile,
                character.reveal_chapter,
                character.gender,
                character.age,
                character.appearance,
                character.personality,
                character.background,
                character.core_motivation,
                character.inner_lack,
                character.role,
                character.faction_id,
                character.verbal_tic,
                character.idle_behavior,
                character.voice_style,
                character.sentence_pattern,
                character.speech_tempo,
                character.core_belief,
                json.dumps(character.moral_taboos, ensure_ascii=False),
                json.dumps(character.active_wounds, ensure_ascii=False),
                character.mental_state,
                character.mental_state_reason,
                json.dumps(character.emotional_arc, ensure_ascii=False),
                character.current_state_summary,
                character.last_updated_chapter,
                character.created_at,
                now,
            )
        logger.debug("Saved character %s in novel %s", character.id, character.novel_id)

    async def delete(self, character_id: CharacterId) -> None:
        pool = await self._get_pool()
        async with pool.acquire() as conn:
            await conn.execute(
                "DELETE FROM unified_characters WHERE id = $1",
                character_id.value,
            )
