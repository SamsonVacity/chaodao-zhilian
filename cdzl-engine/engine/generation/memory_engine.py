"""
MemoryEngine — 角色记忆与上下文编译

对标 cdzl-plotpilot/src/modules/generation/engines/memory-engine.service.ts (256行)

功能：
- 编译角色上下文（用于 LLM prompt 注入）
- 提取角色关键记忆（通过 LLM）
- 编译全角色上下文 + 关系图谱
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional

import aiohttp

from ...domain.value_objects import (
    Memory,
    CharacterContext,
    NovelContext,
    RelationshipContext,
)
from ...shared.enums import LLM_ENGINE_URL

logger = logging.getLogger(__name__)


class MemoryEngine:
    """记忆引擎 — 角色记忆管理"""

    def __init__(self):
        pass

    async def compile_character_context(
        self,
        character_id: str,
        novel_id: str,
        character_data: Optional[Dict[str, Any]] = None,
        relations: Optional[List[Dict[str, Any]]] = None,
        characters_lookup: Optional[Dict[str, Dict[str, Any]]] = None,
        chapter_summaries: Optional[List[Dict[str, Any]]] = None,
    ) -> CharacterContext:
        """为角色编译上下文记忆"""
        char = character_data or {}
        char_name = char.get("name", "未知角色")

        if not character_data:
            return self._default_character_context(character_id, char_name)

        # 处理关系
        relation_contexts: List[RelationshipContext] = []
        if relations and characters_lookup:
            my_relations = [
                r for r in relations
                if r.get("character1Id") == character_id or r.get("character2Id") == character_id
            ]
            for rel in my_relations:
                other_id = (
                    rel.get("character2Id")
                    if rel.get("character1Id") == character_id
                    else rel.get("character1Id")
                )
                other = characters_lookup.get(other_id, {})
                relation_contexts.append(RelationshipContext(
                    target_name=other.get("name", "未知"),
                    relation_type=rel.get("relationType", "未知"),
                    description=rel.get("description", ""),
                ))

        # 处理记忆
        memories: List[Memory] = []
        if chapter_summaries:
            for s in chapter_summaries[-10:]:  # 最近10章
                memories.append(Memory(
                    chapter_number=s.get("chapterNumber", 0),
                    summary=s.get("summary", ""),
                    importance=5,
                    memory_type="event",
                ))

        return CharacterContext(
            character_id=character_id,
            name=char_name,
            current_state=char.get("status", "active"),
            key_memories=memories,
            relationships=relation_contexts,
            recent_actions=[],
            personality=char.get("personality", ""),
        )

    async def compile_all_contexts(
        self,
        novel_id: str,
        characters: Optional[List[Dict[str, Any]]] = None,
        chapter_summaries: Optional[List[Dict[str, Any]]] = None,
        active_foreshadows: Optional[List[Dict[str, Any]]] = None,
        relations: Optional[List[Dict[str, Any]]] = None,
    ) -> NovelContext:
        """编译全角色上下文（用于章节生成的 prompt 注入）"""
        chars = characters or []
        summaries = chapter_summaries or []
        foreshadows = active_foreshadows or []

        # 构建角色查找表
        chars_lookup = {c.get("id", ""): c for c in chars}

        # 获取最新章节号
        latest_chapter = 0
        if summaries:
            latest_chapter = max(
                (s.get("chapterNumber", 0) for s in summaries),
                default=0,
            )

        # 编译各角色上下文
        character_contexts = []
        for char in chars:
            ctx = await self.compile_character_context(
                character_id=char.get("id", ""),
                novel_id=novel_id,
                character_data=char,
                relations=relations,
                characters_lookup=chars_lookup,
                chapter_summaries=summaries,
            )
            character_contexts.append(ctx)

        return NovelContext(
            genre="小说",
            style_guide="",
            current_chapter=latest_chapter,
            plot_summary="\n".join(
                f"第{s.get('chapterNumber', 0)}章：{s.get('summary', '')}"
                for s in summaries[-5:]
            ),
            active_foreshadows=[
                {"id": f.get("id", ""), "title": f.get("title", ""), "status": f.get("status", "")}
                for f in foreshadows
            ],
            characters=character_contexts,
        )

    async def extract_key_memories(
        self,
        character_id: str,
        novel_id: str,
        chapter_summaries: Optional[List[Dict[str, Any]]] = None,
        character_name: str = "",
    ) -> List[Memory]:
        """提取角色关键记忆（通过 LLM）"""
        summaries = chapter_summaries or []
        if not summaries:
            return []

        summaries_text = "\n".join(
            f"第{s.get('chapterNumber', 0)}章：{s.get('summary', '')}"
            for s in summaries[-20:]
        )

        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "systemPrompt": f'从以下章节摘要中提取与角色"{character_name}"相关的关键记忆。\n只返回 JSON 数组：\n[\n  {{ "chapterNumber": 1, "summary": "记忆摘要", "importance": 8, "type": "event|revelation|relationship|growth" }}\n]',
                        "userPrompt": summaries_text,
                        "temperature": 0.3,
                        "maxTokens": 2000,
                    },
                ) as resp:
                    if resp.status != 200:
                        raise RuntimeError(f"LLM responded {resp.status}")
                    data = await resp.json()
                    text = data.get("text") or data.get("output", "")
                    match = re.search(r'\[[\s\S]*\]', text)
                    if match:
                        parsed = json.loads(match.group(0))
                        return [
                            Memory(
                                chapter_number=m.get("chapterNumber", 0),
                                summary=m.get("summary", ""),
                                importance=m.get("importance", 5),
                                memory_type=m.get("type", "event"),
                            )
                            for m in parsed
                        ]
        except Exception as e:
            logger.warning(f"Memory extraction failed for {character_name}: {e}")

        # 降级：返回章节摘要作为记忆
        return [
            Memory(
                chapter_number=s.get("chapterNumber", 0),
                summary=s.get("summary", ""),
                importance=5,
                memory_type="event",
            )
            for s in summaries[-10:]
        ]

    async def compile_relationship_context(
        self,
        character_id: str,
        novel_id: str,
        relations: Optional[List[Dict[str, Any]]] = None,
        characters: Optional[List[Dict[str, Any]]] = None,
    ) -> List[RelationshipContext]:
        """编译角色关系图谱上下文"""
        rels = relations or []
        chars = characters or []
        chars_lookup = {c.get("id", ""): c for c in chars}

        my_relations = [
            r for r in rels
            if r.get("character1Id") == character_id or r.get("character2Id") == character_id
        ]

        result: List[RelationshipContext] = []
        for rel in my_relations:
            other_id = (
                rel.get("character2Id")
                if rel.get("character1Id") == character_id
                else rel.get("character1Id")
            )
            other = chars_lookup.get(other_id, {})
            result.append(RelationshipContext(
                target_name=other.get("name", "未知角色"),
                relation_type=rel.get("relationType", "未知"),
                description=rel.get("description", ""),
            ))

        return result

    def _default_character_context(self, character_id: str, name: str) -> CharacterContext:
        return CharacterContext(
            character_id=character_id,
            name=name,
            current_state="active",
        )


# 全局单例
memory_engine = MemoryEngine()
