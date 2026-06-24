"""
章节管理服务 — CRUD、草稿、微节拍、提示词、结构分析、AI 评审
"""
import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class ChaptersService:
    """章节管理：CRUD + 草稿 + 微节拍 + 提示词 + AI 评审"""

    def __init__(self):
        self._chapters: Dict[str, Dict] = {}
        self._drafts: Dict[str, List[Dict]] = {}
        self._micro_beats: Dict[str, Dict] = {}
        self._llm_base_url = "http://127.0.0.1:18006/api/v1/engine/llm/generate-raw"

    # ─────────────────── 辅助 ───────────────────

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    async def _validate_novel(self, novel_id: str, user_id: str) -> bool:
        """委托给 novels_service 校验小说归属"""
        return True  # 调用方应在 router 层校验

    # ─────────────────── 章节 CRUD ───────────────────

    async def list_by_novel(self, novel_id: str, user_id: str) -> List[Dict]:
        chapters = [
            c for c in self._chapters.values()
            if c["novel_id"] == novel_id
        ]
        chapters.sort(key=lambda c: c.get("number", 0))
        return chapters

    async def get_one(self, novel_id: str, chapter_id: str, user_id: str) -> Optional[Dict]:
        c = self._chapters.get(chapter_id)
        if c and c["novel_id"] == novel_id:
            return c
        return None

    async def get_by_number(self, novel_id: str, chapter_number: int, user_id: str) -> Optional[Dict]:
        for c in self._chapters.values():
            if c["novel_id"] == novel_id and c["number"] == chapter_number:
                return c
        return None

    async def create(self, novel_id: str, data: Dict, user_id: str) -> Dict:
        cid = self._uid()
        now = self._now()
        chapter = {
            "id": cid,
            "novel_id": novel_id,
            "user_id": user_id,
            "number": data.get("number", 1),
            "title": data.get("title", ""),
            "raw_text": data.get("raw_text", ""),
            "word_count": data.get("word_count", len(data.get("raw_text", ""))),
            "status": data.get("status", "draft"),
            "summary": data.get("summary", ""),
            "created_at": now,
            "updated_at": now,
        }
        self._chapters[cid] = chapter
        logger.info(f"Chapter created: {cid} (novel={novel_id}, number={chapter['number']})")
        return chapter

    async def update(self, novel_id: str, chapter_id: str, data: Dict, user_id: str) -> Optional[Dict]:
        c = await self.get_one(novel_id, chapter_id, user_id)
        if not c:
            return None
        for key in ("title", "raw_text", "word_count", "status", "summary"):
            if key in data:
                c[key] = data[key]
        c["updated_at"] = self._now()
        self._chapters[chapter_id] = c
        return c

    async def delete(self, novel_id: str, chapter_id: str, user_id: str) -> bool:
        c = await self.get_one(novel_id, chapter_id, user_id)
        if not c:
            return False
        del self._chapters[chapter_id]
        # 清理关联草稿和微节拍
        self._drafts.pop(chapter_id, None)
        self._micro_beats.pop(chapter_id, None)
        return True

    # ─────────────────── Raw Text ───────────────────

    async def get_raw_text(self, novel_id: str, chapter_number: int, user_id: str) -> Optional[Dict]:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            return None
        return {"chapter_id": c["id"], "content": c.get("raw_text", "")}

    # ─────────────────── Ensure Chapter ───────────────────

    async def ensure_chapter(self, novel_id: str, chapter_number: int, data: Dict, user_id: str) -> Dict:
        existing = await self.get_by_number(novel_id, chapter_number, user_id)
        if existing:
            return existing
        return await self.create(novel_id, {
            "number": chapter_number,
            "title": data.get("title", f"第{chapter_number}章"),
            "raw_text": data.get("raw_text", ""),
        }, user_id)

    # ─────────────────── Micro Beats ───────────────────

    async def get_micro_beats(self, novel_id: str, chapter_number: int, user_id: str) -> Dict:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            return {"beats": []}
        beats = self._micro_beats.get(c["id"], {"chapter_id": c["id"], "beats": []})
        return beats

    async def set_micro_beats(self, novel_id: str, chapter_number: int, beats: List[Dict], user_id: str) -> Dict:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            c = await self.create(novel_id, {"number": chapter_number, "title": f"第{chapter_number}章"}, user_id)
        data = {"chapter_id": c["id"], "beats": beats, "updated_at": self._now()}
        self._micro_beats[c["id"]] = data
        return data

    # ─────────────────── Hint ───────────────────

    async def update_hint(self, novel_id: str, chapter_number: int, hint: str, user_id: str) -> Dict:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            return {"message": "Chapter not found"}
        c["hint"] = hint
        c["updated_at"] = self._now()
        self._chapters[c["id"]] = c
        return {"chapter_id": c["id"], "hint": hint}

    # ─────────────────── Structure Analysis ───────────────────

    async def get_structure(self, novel_id: str, chapter_number: int, user_id: str) -> Dict:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            return {"message": "Chapter not found"}
        beats = self._micro_beats.get(c["id"], {}).get("beats", [])
        return {
            "chapter_id": c["id"],
            "chapter_number": c["number"],
            "title": c["title"],
            "word_count": c.get("word_count", 0),
            "micro_beats_count": len(beats),
            "beats": beats,
        }

    # ─────────────────── Drafts ───────────────────

    async def save_draft(self, novel_id: str, chapter_number: int, data: Dict, user_id: str) -> Dict:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            c = await self.create(novel_id, {"number": chapter_number, "title": f"第{chapter_number}章"}, user_id)
        draft = {
            "id": self._uid(),
            "chapter_id": c["id"],
            "content": data.get("content", ""),
            "version_label": data.get("version_label", ""),
            "created_at": self._now(),
        }
        if c["id"] not in self._drafts:
            self._drafts[c["id"]] = []
        self._drafts[c["id"]].append(draft)
        return draft

    async def list_drafts(self, novel_id: str, chapter_number: int, user_id: str) -> List[Dict]:
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            return []
        return self._drafts.get(c["id"], [])

    # ─────────────────── AI Review ───────────────────

    async def ai_review(self, novel_id: str, chapter_number: int, user_id: str) -> Dict:
        """调用 LLM 进行章节 AI 评审（7 维度）"""
        c = await self.get_by_number(novel_id, chapter_number, user_id)
        if not c:
            return {"error": "Chapter not found"}

        import aiohttp
        try:
            async with aiohttp.ClientSession() as session:
                payload = {
                    "systemPrompt": self._REVIEW_SYSTEM_PROMPT,
                    "userPrompt": f"章节内容：\n{c.get('raw_text', '')}",
                    "temperature": 0.3,
                    "maxTokens": 2000,
                    "responseFormat": "json_object",
                }
                async with session.post(self._llm_base_url, json=payload, timeout=aiohttp.ClientTimeout(total=60)) as resp:
                    data = await resp.json()
                    result = json.loads(data.get("text", "{}"))
                    return {
                        "chapter_id": c["id"],
                        "chapter_number": c["number"],
                        "scores": result,
                        "reviewed_at": self._now(),
                    }
        except Exception as e:
            logger.error(f"AI review failed for chapter {c['id']}: {e}")
            return {"error": str(e), "chapter_id": c["id"]}

    _REVIEW_SYSTEM_PROMPT = """你是一位资深小说编辑。请从以下 7 个维度评审本章节：
1. 情节推进 (plot_progression) - 0~100
2. 角色塑造 (character_development) - 0~100
3. 文笔质量 (prose_quality) - 0~100
4. 节奏把控 (pacing) - 0~100
5. 情感张力 (emotional_tension) - 0~100
6. 伏笔运用 (foreshadowing) - 0~100
7. 读者吸引力 (reader_engagement) - 0~100
并给出总评 (overall_comment)、亮点 (highlights) 和修改建议 (suggestions)。
返回 JSON 格式。"""


# 全局单例
_chapters_service: Optional[ChaptersService] = None


def get_chapters_service() -> ChaptersService:
    global _chapters_service
    if _chapters_service is None:
        _chapters_service = ChaptersService()
    return _chapters_service
