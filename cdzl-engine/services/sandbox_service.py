"""
Sandbox Service — 对话生成沙箱
Port from: cdzl-plotpilot/src/modules/sandbox/sandbox.service.ts
"""
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any

from application.interfaces import IDatabaseClient

logger = logging.getLogger(__name__)


class SandboxService:
    """对话沙箱服务 — 角色锚点管理 & 对话生成"""

    def __init__(self, db: IDatabaseClient = None, llm_service=None):
        self.db = db
        self.llm = llm_service

    async def _check_novel(self, novel_id: str, user_id: str) -> Optional[Dict]:
        novel = await self._db_find_one("novels", {"id": novel_id, "user_id": user_id})
        if not novel:
            raise ValueError("Novel not found")
        return novel

    # ========================================================================
    # Dialogue Whitelist
    # ========================================================================

    async def get_dialogue_whitelist(
        self, novel_id: str, user_id: str, chapter_number: Optional[int] = None, speaker: Optional[str] = None
    ) -> List[Dict]:
        """从叙事事件中提取对话白名单"""
        where = {"novel_id": novel_id, "user_id": user_id}
        if chapter_number is not None:
            where["chapter_number"] = chapter_number

        events = await self._db_find("narrative_events", where, order_by="chapter_number ASC")

        entries = []
        for event in events:
            tags = self._parse_json_array(event.get("tags", "[]"))
            if "对话" in tags or "对白" in tags:
                entry = {
                    "event_id": event.get("id") or event.get("event_id"),
                    "chapter_number": event.get("chapter_number", 0),
                    "summary": event.get("event_summary", ""),
                    "speaker": self._extract_speaker(event.get("event_summary", "")),
                    "tags": tags,
                }
                if speaker and speaker not in entry["speaker"]:
                    continue
                entries.append(entry)

        return entries

    def _extract_speaker(self, summary: str) -> str:
        """从摘要中提取说话人"""
        # 简单启发式：查找「XXX」模式
        import re
        match = re.search(r'「([^」]+)」', summary)
        if match:
            return match.group(1)
        return "未知"

    # ========================================================================
    # Character Anchor
    # ========================================================================

    async def get_character_anchor(self, novel_id: str, user_id: str, character_id: str) -> Dict:
        """获取角色心理锚点"""
        await self._check_novel(novel_id, user_id)
        character = await self._db_find_one("characters", {"id": character_id, "novel_id": novel_id, "user_id": user_id})
        if not character:
            raise ValueError("Character not found")

        # 从角色数据中解析 voice_anchors
        voice_anchors = self._parse_json(character.get("voice_anchors", "{}"))

        return {
            "character_id": character_id,
            "character_name": character.get("name", ""),
            "personality": character.get("personality", ""),
            "voice_anchors": voice_anchors or {
                "emotional_state": "neutral",
                "speech_pattern": "",
                "behavioral_habits": "",
                "core_beliefs": "",
                "current_goal": "",
            },
        }

    async def save_character_anchor(self, novel_id: str, user_id: str, character_id: str, data: Dict) -> Dict:
        """保存角色心理锚点"""
        await self._check_novel(novel_id, user_id)
        character = await self._db_find_one("characters", {"id": character_id, "novel_id": novel_id, "user_id": user_id})
        if not character:
            raise ValueError("Character not found")

        anchors = data.get("voice_anchors", data)
        character["voice_anchors"] = json.dumps(anchors)
        character["updated_at"] = self._now()
        await self._db_update("characters", {"id": character_id}, character)

        return {"success": True, "character_id": character_id}

    # ========================================================================
    # Generate Dialogue
    # ========================================================================

    async def generate_dialogue(self, novel_id: str, user_id: str, data: Dict) -> Dict:
        """生成对话"""
        await self._check_novel(novel_id, user_id)

        character_ids = data.get("character_ids", [])
        scene_context = data.get("scene_context", "")
        style_guide = data.get("style_guide", "")
        target_length = data.get("target_length", 500)

        # 加载角色信息
        characters = []
        for cid in character_ids:
            char = await self._db_find_one("characters", {"id": cid, "novel_id": novel_id, "user_id": user_id})
            if char:
                characters.append(char)

        if not characters:
            raise ValueError("No valid characters found")

        # 加载角色关系
        relations = []
        for i, char_a in enumerate(characters):
            for char_b in characters[i + 1:]:
                rel = await self._db_find_one(
                    "character_relations",
                    {"character_a_id": char_a["id"], "character_b_id": char_b["id"], "novel_id": novel_id}
                )
                if not rel:
                    rel = await self._db_find_one(
                        "character_relations",
                        {"character_a_id": char_b["id"], "character_b_id": char_a["id"], "novel_id": novel_id}
                    )
                if rel:
                    relations.append(rel)

        # 构建 LLM prompt
        char_descriptions = []
        for char in characters:
            anchors = self._parse_json(char.get("voice_anchors", "{}"))
            desc = f"{char['name']}（{char.get('personality', '')}）"
            if anchors:
                emotional = anchors.get("emotional_state", "")
                speech = anchors.get("speech_pattern", "")
                goal = anchors.get("current_goal", "")
                desc += f" [情绪: {emotional}, 语言习惯: {speech}, 当前目标: {goal}]"
            char_descriptions.append(desc)

        relation_descriptions = []
        for rel in relations:
            relation_descriptions.append(f"{rel.get('character_a_name', '')} ↔ {rel.get('character_b_name', '')}: {rel.get('description', '')}")

        prompt = f"""你是小说对话生成器。请根据以下信息生成一段角色对话。

场景：{scene_context}

角色：
{chr(10).join(f'- {d}' for d in char_descriptions)}

角色关系：
{chr(10).join(f'- {r}' for r in relation_descriptions) if relation_descriptions else '无特殊关系'}

风格要求：{style_guide if style_guide else '自然流畅的中文小说对白风格'}

字数目标：约 {target_length} 字

请只输出对话内容（含必要的情境描写），不要添加额外的解释。"""

        dialogue = ""
        token_usage = 0

        if self.llm:
            try:
                response = await self.llm.generate(prompt, max_tokens=target_length * 2)
                dialogue = response
                token_usage = len(response)
            except Exception as e:
                logger.error(f"LLM dialogue generation failed: {e}")
                dialogue = f"[对话生成失败: {e}]"
        else:
            dialogue = f"[LLM 未配置] 场景「{scene_context}」中，{'、'.join(c['name'] for c in characters)} 之间的对话..."

        now = self._now()
        entry = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "character_ids": json.dumps(character_ids),
            "scene_context": scene_context,
            "style_guide": style_guide,
            "dialogue": dialogue,
            "token_usage": token_usage,
            "created_at": now,
        }
        await self._db_insert("dialogue_entries", entry)

        return entry

    # ========================================================================
    # Dialogue Entry CRUD
    # ========================================================================

    async def list_dialogue_entries(self, novel_id: str, user_id: str) -> List[Dict]:
        await self._check_novel(novel_id, user_id)
        return await self._db_find(
            "dialogue_entries",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="created_at DESC",
        )

    async def get_dialogue_entry(self, novel_id: str, user_id: str, entry_id: str) -> Optional[Dict]:
        await self._check_novel(novel_id, user_id)
        return await self._db_find_one("dialogue_entries", {"id": entry_id, "novel_id": novel_id, "user_id": user_id})

    async def update_dialogue_entry(self, novel_id: str, user_id: str, entry_id: str, data: Dict) -> Optional[Dict]:
        await self._check_novel(novel_id, user_id)
        entry = await self._db_find_one("dialogue_entries", {"id": entry_id, "novel_id": novel_id, "user_id": user_id})
        if not entry:
            return None
        for key in ["dialogue", "scene_context", "style_guide"]:
            if key in data:
                entry[key] = data[key]
        entry["updated_at"] = self._now()
        await self._db_update("dialogue_entries", {"id": entry_id}, entry)
        return entry

    async def delete_dialogue_entry(self, novel_id: str, user_id: str, entry_id: str) -> bool:
        await self._check_novel(novel_id, user_id)
        entry = await self._db_find_one("dialogue_entries", {"id": entry_id, "novel_id": novel_id, "user_id": user_id})
        if not entry:
            return False
        await self._db_delete("dialogue_entries", {"id": entry_id})
        return True

    # ========================================================================
    # Helpers
    # ========================================================================

    @staticmethod
    def _parse_json(raw: str) -> Dict:
        try:
            return json.loads(raw) if raw else {}
        except (json.JSONDecodeError, TypeError):
            return {}

    @staticmethod
    def _parse_json_array(raw: str) -> List:
        try:
            result = json.loads(raw) if raw else []
            return result if isinstance(result, list) else []
        except (json.JSONDecodeError, TypeError):
            return []

    async def _db_find(self, table: str, where: Dict, order_by: str = None) -> List[Dict]:
        if self.db:
            return await self.db.find(table, where, order_by)
        return []

    async def _db_find_one(self, table: str, where: Dict) -> Optional[Dict]:
        if self.db:
            return await self.db.find_one(table, where)
        return None

    async def _db_insert(self, table: str, entity: Dict) -> None:
        if self.db:
            await self.db.insert(table, entity)

    async def _db_update(self, table: str, where: Dict, entity: Dict) -> None:
        if self.db:
            await self.db.update(table, where, entity)

    async def _db_delete(self, table: str, where: Dict) -> None:
        if self.db:
            await self.db.delete(table, where)

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()
