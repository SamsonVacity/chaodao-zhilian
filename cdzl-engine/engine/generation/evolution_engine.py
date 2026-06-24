"""
EvolutionEngine — 角色/关系/世界观/时间线演化追踪

对标 cdzl-plotpilot/src/modules/generation/engines/evolution-engine.service.ts (311行)

功能：
- 角色状态演化（根据新章节更新角色状态）
- 关系演化（检测和更新角色关系变化）
- 世界观设定演化
- 时间线推进
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional

import aiohttp

from ..domain.value_objects import (
    CharacterStateChange,
    RelationshipChange,
    WorldSettingChange,
    TimelineAdvance,
    ChangeType,
)
from ..shared.enums import LLM_ENGINE_URL, EVOLUTION_SYSTEM_PROMPT

logger = logging.getLogger(__name__)


class EvolutionEngine:
    """演化引擎 — 追踪故事世界的状态变迁"""

    def __init__(self):
        pass

    async def evolve_character_states(
        self,
        novel_id: str,
        chapter_content: str,
        chapter_number: int,
        characters: Optional[List[Dict[str, Any]]] = None,
    ) -> List[CharacterStateChange]:
        """角色状态演化：根据新章节分析角色状态变化"""
        chars = characters or []
        if not chapter_content or not chars:
            return []

        try:
            user_prompt = json.dumps({
                "chapter_content": chapter_content[:5000],
                "characters": [
                    {
                        "id": c.get("id"),
                        "name": c.get("name"),
                        "currentStatus": c.get("status"),
                        "personality": c.get("personality"),
                        "role": c.get("role"),
                    }
                    for c in chars
                ],
            }, ensure_ascii=False)

            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "systemPrompt": EVOLUTION_SYSTEM_PROMPT,
                        "userPrompt": user_prompt,
                        "temperature": 0.3,
                        "maxTokens": 2000,
                    },
                ) as resp:
                    if resp.status != 200:
                        raise RuntimeError(f"LLM responded {resp.status}")
                    data = await resp.json()
                    text = data.get("text") or data.get("output", "")
                    match = re.search(r'\{[\s\S]*\}', text)
                    if not match:
                        return []

                    parsed = json.loads(match.group(0))
                    changes: List[CharacterStateChange] = []

                    for cc in parsed.get("characterChanges", []):
                        char = next(
                            (c for c in chars if
                             cc.get("characterName", "").lower() in c.get("name", "").lower()),
                            None,
                        )
                        if char and cc.get("changeType") and cc.get("changeType") != "none":
                            try:
                                change_type = ChangeType(cc["changeType"])
                            except ValueError:
                                change_type = ChangeType.NONE

                            changes.append(CharacterStateChange(
                                character_id=char.get("id", ""),
                                character_name=char.get("name", ""),
                                before_state=char.get("status", "active"),
                                after_state=cc.get("stateChange", char.get("status", "active")),
                                change_type=change_type,
                            ))

                    return changes
        except Exception as e:
            logger.warning(f"Character evolution failed: {e}")
            return []

    async def evolve_relationships(
        self,
        novel_id: str,
        chapter_content: str,
        chapter_number: int,
        relations: Optional[List[Dict[str, Any]]] = None,
        characters: Optional[List[Dict[str, Any]]] = None,
    ) -> List[RelationshipChange]:
        """关系演化：检测角色关系变化"""
        rels = relations or []
        chars = characters or []
        if not chapter_content or not rels:
            return []

        try:
            user_prompt = json.dumps({
                "chapter_content": chapter_content[:4000],
                "existingRelations": [
                    {
                        "id": r.get("id"),
                        "characterId": r.get("characterId") or r.get("character1Id"),
                        "targetCharacterId": r.get("targetCharacterId") or r.get("character2Id"),
                        "relationType": r.get("relationType"),
                    }
                    for r in rels
                ],
                "characters": [{"id": c.get("id"), "name": c.get("name")} for c in chars],
            }, ensure_ascii=False)

            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "systemPrompt": '分析本章中角色关系的变化。只返回 JSON：\n{\n  "relationshipChanges": [\n    { "character1": "角色1名", "character2": "角色2名", "changeDescription": "变化描述" }\n  ]\n}',
                        "userPrompt": user_prompt,
                        "temperature": 0.3,
                        "maxTokens": 1000,
                    },
                ) as resp:
                    if resp.status != 200:
                        raise RuntimeError(f"LLM responded {resp.status}")
                    data = await resp.json()
                    text = data.get("text") or data.get("output", "")
                    match = re.search(r'\{[\s\S]*\}', text)
                    if not match:
                        return []

                    parsed = json.loads(match.group(0))
                    changes: List[RelationshipChange] = []

                    for rc in parsed.get("relationshipChanges", []):
                        c1 = next(
                            (c for c in chars if rc.get("character1", "") in c.get("name", "")),
                            None,
                        )
                        c2 = next(
                            (c for c in chars if rc.get("character2", "") in c.get("name", "")),
                            None,
                        )
                        if c1 and c2:
                            existing = next(
                                (r for r in rels if
                                 (r.get("characterId") == c1["id"] and r.get("targetCharacterId") == c2["id"]) or
                                 (r.get("characterId") == c2["id"] and r.get("targetCharacterId") == c1["id"]) or
                                 (r.get("character1Id") == c1["id"] and r.get("character2Id") == c2["id"]) or
                                 (r.get("character1Id") == c2["id"] and r.get("character2Id") == c1["id"])),
                                None,
                            )
                            if existing:
                                changes.append(RelationshipChange(
                                    character_id=c1["id"],
                                    target_character_id=c2["id"],
                                    before_relation=existing.get("relationType", "未知"),
                                    after_relation=rc.get("changeDescription", existing.get("relationType", "")),
                                    change_description=rc.get("changeDescription", ""),
                                ))

                    return changes
        except Exception as e:
            logger.warning(f"Relationship evolution failed: {e}")
            return []

    async def evolve_world_settings(
        self,
        novel_id: str,
        chapter_content: str,
        chapter_number: int,
        settings: Optional[List[Dict[str, Any]]] = None,
    ) -> List[WorldSettingChange]:
        """世界观设定演化"""
        wsettings = settings or []
        if not chapter_content or not wsettings:
            return []

        try:
            user_prompt = json.dumps({
                "chapter_content": chapter_content[:4000],
                "worldSettings": [
                    {"id": s.get("id"), "name": s.get("name"), "description": s.get("description")}
                    for s in wsettings
                ],
            }, ensure_ascii=False)

            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "systemPrompt": '分析本章中是否有新的世界观信息需要记录。只返回 JSON：\n{\n  "changes": [\n    { "settingName": "设定名", "newInfo": "新信息" }\n  ]\n}',
                        "userPrompt": user_prompt,
                        "temperature": 0.3,
                        "maxTokens": 1000,
                    },
                ) as resp:
                    if resp.status != 200:
                        return []
                    data = await resp.json()
                    text = data.get("text") or data.get("output", "")
                    match = re.search(r'\{[\s\S]*\}', text)
                    if not match:
                        return []

                    parsed = json.loads(match.group(0))
                    changes: List[WorldSettingChange] = []

                    for wc in parsed.get("changes", []):
                        setting = next(
                            (s for s in wsettings if wc.get("settingName", "") in s.get("name", "")),
                            None,
                        )
                        if setting and wc.get("newInfo"):
                            new_desc = (setting.get("description", "") or "") + f"\n[Ch{chapter_number}] {wc['newInfo']}"
                            changes.append(WorldSettingChange(
                                setting_id=setting.get("id", ""),
                                setting_name=setting.get("name", ""),
                                before_description=setting.get("description", "") or "",
                                after_description=new_desc,
                                change_description=wc["newInfo"],
                            ))

                    return changes
        except Exception as e:
            logger.warning(f"World setting evolution failed: {e}")
            return []

    async def advance_timeline(
        self,
        novel_id: str,
        chapter_number: int,
        chapter_title: str = "",
        previous_timeline: str = "",
    ) -> TimelineAdvance:
        """时间线推进"""
        prev = previous_timeline or "故事开始"

        return TimelineAdvance(
            previous_timeline=prev,
            current_timeline=f"第{chapter_number}章：{chapter_title}",
            time_jump="未检测到明显时间跳跃",
            chapter_number=chapter_number,
        )


# 全局单例
evolution_engine = EvolutionEngine()
