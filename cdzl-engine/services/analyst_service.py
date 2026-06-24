"""
Analyst Service — 叙事分析 & 伏笔账本
Port from: cdzl-plotpilot/src/modules/analyst/analyst.service.ts
"""
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any

from application.interfaces import IDatabaseClient

logger = logging.getLogger(__name__)


class AnalystService:
    """叙事分析服务 — 伏笔账本 / 风格评分 / 状态回放"""

    def __init__(self, db: IDatabaseClient = None, llm_service=None):
        self.db = db
        self.llm = llm_service

    async def _check_novel(self, novel_id: str, user_id: str) -> Optional[Dict]:
        novel = await self._db_find_one("novels", {"id": novel_id, "user_id": user_id})
        if not novel:
            raise ValueError("Novel not found")
        return novel

    # ========================================================================
    # Foreshadow Ledger (Subtext Ledger)
    # ========================================================================

    async def create_ledger_entry(self, user_id: str, data: Dict) -> Dict:
        """创建伏笔账本条目"""
        await self._check_novel(data.get("novel_id", ""), user_id)
        now = self._now()
        entity = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": data.get("novel_id", ""),
            "chapter": data.get("chapter", 0),
            "content": data.get("content", ""),
            "type": data.get("type", "foreshadow"),
            "status": data.get("status", "planted"),
            "resolve_chapter": data.get("resolve_chapter"),
            "resolve_note": data.get("resolve_note", ""),
            "notes": data.get("notes", ""),
            "created_at": now,
            "updated_at": now,
        }
        await self._db_insert("subtext_ledger_entries", entity)
        return entity

    async def list_ledger_entries(self, user_id: str, novel_id: str, status: Optional[str] = None) -> List[Dict]:
        """列出伏笔账本条目"""
        await self._check_novel(novel_id, user_id)
        where = {"novel_id": novel_id, "user_id": user_id}
        if status:
            where["status"] = status
        return await self._db_find("subtext_ledger_entries", where, order_by="chapter ASC")

    async def get_ledger_entry(self, user_id: str, novel_id: str, entry_id: str) -> Optional[Dict]:
        """获取单个伏笔条目"""
        return await self._db_find_one("subtext_ledger_entries", {"id": entry_id, "novel_id": novel_id, "user_id": user_id})

    async def update_ledger_entry(self, user_id: str, novel_id: str, entry_id: str, data: Dict) -> Optional[Dict]:
        """更新伏笔条目"""
        entry = await self.get_ledger_entry(user_id, novel_id, entry_id)
        if not entry:
            return None
        for key in ["chapter", "content", "type", "status", "resolve_chapter", "resolve_note", "notes"]:
            if key in data:
                entry[key] = data[key]
        entry["updated_at"] = self._now()
        await self._db_update("subtext_ledger_entries", {"id": entry_id}, entry)
        return entry

    async def delete_ledger_entry(self, user_id: str, novel_id: str, entry_id: str) -> bool:
        """删除伏笔条目"""
        entry = await self.get_ledger_entry(user_id, novel_id, entry_id)
        if not entry:
            return False
        await self._db_delete("subtext_ledger_entries", {"id": entry_id})
        return True

    # ========================================================================
    # Voice Sample (Analyst version)
    # ========================================================================

    async def list_voice_samples(self, user_id: str, novel_id: str) -> List[Dict]:
        await self._check_novel(novel_id, user_id)
        return await self._db_find(
            "voice_samples", {"novel_id": novel_id, "user_id": user_id}, order_by="created_at DESC"
        )

    async def create_voice_sample(self, user_id: str, novel_id: str, data: Dict) -> Dict:
        await self._check_novel(novel_id, user_id)
        now = self._now()
        entity = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "title": data.get("title", ""),
            "content": data.get("content", ""),
            "source_type": data.get("source_type", "manual"),
            "author": data.get("author", ""),
            "tags": json.dumps(data.get("tags", [])) if isinstance(data.get("tags"), list) else "[]",
            "created_at": now,
            "updated_at": now,
        }
        await self._db_insert("voice_samples", entity)
        return entity

    async def delete_voice_sample(self, user_id: str, novel_id: str, sample_id: str) -> Dict:
        sample = await self._db_find_one("voice_samples", {"id": sample_id, "novel_id": novel_id, "user_id": user_id})
        if not sample:
            raise ValueError("Voice sample not found")
        await self._db_delete("voice_samples", {"id": sample_id})
        return {"deleted": True}

    # ========================================================================
    # Voice Fingerprint (Analyst version)
    # ========================================================================

    async def generate_fingerprint(self, user_id: str, novel_id: str, sample_ids: Optional[List[str]] = None) -> Dict:
        await self._check_novel(novel_id, user_id)
        if sample_ids:
            samples = await self._db_find("voice_samples", {"id": ("in", sample_ids), "novel_id": novel_id, "user_id": user_id})
        else:
            samples = await self._db_find("voice_samples", {"novel_id": novel_id, "user_id": user_id})

        if not samples:
            raise ValueError("No voice samples found")

        combined = "\n\n".join(s.get("content", "") for s in samples)

        # 简单统计
        sentences = [s.strip() for s in combined.replace("！", "。").replace("？", "。").split("。") if s.strip()]
        chars = list(combined.replace("\n", " "))

        metrics = {
            "avg_sentence_length": sum(len(s) for s in sentences) / len(sentences) if sentences else 0,
            "total_samples": len(samples),
            "total_chars": len(chars),
        }

        now = self._now()
        fingerprint = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "metrics": json.dumps(metrics),
            "sample_count": len(samples),
            "generated_at": now,
            "created_at": now,
        }
        await self._db_insert("voice_fingerprints", fingerprint)
        return fingerprint

    async def get_latest_fingerprint(self, user_id: str, novel_id: str) -> Optional[Dict]:
        results = await self._db_find(
            "voice_fingerprints", {"novel_id": novel_id, "user_id": user_id}, order_by="generated_at DESC"
        )
        return results[0] if results else None

    # ========================================================================
    # Style Score
    # ========================================================================

    async def score_chapter_style(self, user_id: str, novel_id: str, chapter_id: str, chapter_text: str) -> Dict:
        """对章节进行风格评分"""
        await self._check_novel(novel_id, user_id)

        # 启发式评分
        sentences = [s.strip() for s in chapter_text.replace("！", "。").replace("？", "。").split("。") if s.strip()]
        words = chapter_text.replace("\n", " ").split()
        paragraphs = [p.strip() for p in chapter_text.split("\n") if p.strip()]

        scores = {
            "sentence_fluency": min(100, max(0, 80 if sentences and sum(len(s) for s in sentences) / len(sentences) > 10 else 60)),
            "paragraph_structure": min(100, max(0, 75 if paragraphs and sum(len(p) for p in paragraphs) / len(paragraphs) < 500 else 65)),
            "dialogue_quality": min(100, max(0, 70)),
            "description_richness": min(100, max(0, 72)),
            "pacing": min(100, max(0, 68)),
        }

        # 如果 LLM 可用，做更准确评分
        if self.llm:
            try:
                llm_scores = await self._llm_score_style(chapter_text[:3000])
                if llm_scores:
                    scores.update(llm_scores)
            except Exception as e:
                logger.warning(f"LLM style scoring failed: {e}")

        overall = round(sum(scores.values()) / len(scores), 1)

        now = self._now()
        style_score = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "chapter_id": chapter_id,
            "scores": json.dumps(scores),
            "overall_score": overall,
            "is_anomaly": overall < 60,
            "created_at": now,
        }
        await self._db_insert("style_scores", style_score)
        return style_score

    async def _llm_score_style(self, text: str) -> Optional[Dict]:
        prompt = f"""评估以下文本的写作质量，给出 5 个维度分数（0-100）：
1. sentence_fluency（语句流畅度）
2. paragraph_structure（段落结构）
3. dialogue_quality（对话质量）
4. description_richness（描写丰富度）
5. pacing（节奏感）

文本：
{text}

以 JSON 格式回复：{{"sentence_fluency": 80, "paragraph_structure": 75, ...}}"""
        try:
            response = await self.llm.generate(prompt, response_format={"type": "json_object"})
            return json.loads(response)
        except Exception:
            return None

    async def get_chapter_scores(self, user_id: str, novel_id: str) -> List[Dict]:
        await self._check_novel(novel_id, user_id)
        return await self._db_find("style_scores", {"novel_id": novel_id, "user_id": user_id}, order_by="created_at DESC")

    # ========================================================================
    # Narrative State Replay
    # ========================================================================

    async def replay_narrative_state(self, user_id: str, novel_id: str, chapter_number: int) -> Dict:
        """回放指定章节的叙事状态"""
        await self._check_novel(novel_id, user_id)

        # 收集该章节及之前的数据
        events = await self._db_find(
            "narrative_events",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="chapter_number ASC",
        )
        events_up_to = [e for e in events if e.get("chapter_number", 0) <= chapter_number]

        ledger = await self.list_ledger_entries(user_id, novel_id)
        active_foreshadows = [e for e in ledger if e.get("status") == "planted" and e.get("chapter", 0) <= chapter_number]

        characters = await self._db_find("characters", {"novel_id": novel_id, "user_id": user_id})

        state = {
            "novel_id": novel_id,
            "chapter_number": chapter_number,
            "total_events": len(events_up_to),
            "active_foreshadows": len(active_foreshadows),
            "character_count": len(characters),
            "event_tags": list(set(
                tag for e in events_up_to
                for tag in self._parse_json_array(e.get("tags", "[]"))
            )),
            "foreshadow_statuses": {
                e.get("id", ""): {
                    "content": e.get("content", ""),
                    "chapter": e.get("chapter", 0),
                    "status": e.get("status", ""),
                } for e in active_foreshadows[:20]
            },
        }

        # 如果 LLM 可用，生成状态摘要
        if self.llm:
            try:
                state["llm_summary"] = await self._llm_summarize_state(state, chapter_number)
            except Exception as e:
                logger.warning(f"LLM state summary failed: {e}")

        return state

    async def _llm_summarize_state(self, state: Dict, chapter_number: int) -> str:
        prompt = f"""用 2-3 句话总结第 {chapter_number} 章时的叙事状态：
- 事件数：{state['total_events']}
- 活跃伏笔数：{state['active_foreshadows']}
- 角色数：{state['character_count']}
- 最近事件标签：{', '.join(state.get('event_tags', []))}
"""
        if self.llm:
            return await self.llm.generate(prompt)
        return ""

    # ========================================================================
    # Helpers
    # ========================================================================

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
