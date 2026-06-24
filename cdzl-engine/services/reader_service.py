"""
读者模拟服务 — LLM 驱动的三种读者人格评分
"""
import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

PERSONAS = ["hardcore", "casual", "nitpicker"]
PERSONA_LABELS = {
    "hardcore": "硬核粉丝",
    "casual": "休闲读者",
    "nitpicker": "挑刺党",
}

REVIEW_SYSTEM_PROMPT = """你是一位{persona_label}读者。阅读以下小说章节，给出四维度评分和反馈。
返回JSON:
{{
  "suspenseRetention": 0-100,
  "thrillScore": 0-100,
  "churnRisk": 0-100,
  "emotionalResonance": 0-100,
  "oneLineVerdict": "一句话总评",
  "highlights": ["亮点1","亮点2"],
  "painPoints": ["痛点1"],
  "suggestions": ["建议1"],
  "overallReadability": 0-100,
  "chapterHookStrength": "weak|medium|strong",
  "pacingVerdict": "节奏总评"
}}"""


class ReaderService:
    """读者模拟：LLM 驱动的多维度评分"""

    def __init__(self):
        self._feedbacks: Dict[str, List[Dict]] = {}  # novel_id -> feedbacks
        self._llm_base_url = "http://127.0.0.1:18006/api/v1/engine/llm/generate-raw"

    def _now(self) -> str:
        return datetime.utcnow().isoformat()

    def _uid(self) -> str:
        return str(uuid.uuid4())

    async def simulate_readers(self, user_id: str, data: Dict) -> List[Dict]:
        """模拟三种读者人格评分"""
        novel_id = data.get("novel_id", "")
        chapter_number = data.get("chapter_number", 0)
        chapter_content = data.get("chapter_content", "")
        chapter_summary = data.get("chapter_summary", "")

        import aiohttp
        feedbacks = []

        for persona in PERSONAS:
            try:
                system_prompt = REVIEW_SYSTEM_PROMPT.format(persona_label=PERSONA_LABELS[persona])
                user_prompt = f"章节内容：\n{chapter_content}"
                if chapter_summary:
                    user_prompt += f"\n\n章节摘要：{chapter_summary}"

                async with aiohttp.ClientSession() as session:
                    payload = {
                        "systemPrompt": system_prompt,
                        "userPrompt": user_prompt,
                        "temperature": 0.7,
                        "maxTokens": 1000,
                        "responseFormat": "json_object",
                    }
                    async with session.post(
                        self._llm_base_url, json=payload,
                        timeout=aiohttp.ClientTimeout(total=30)
                    ) as resp:
                        resp_data = await resp.json()
                        parsed = json.loads(resp_data.get("text", "{}"))

                        feedback = {
                            "id": self._uid(),
                            "novel_id": novel_id,
                            "user_id": user_id,
                            "chapter_number": chapter_number,
                            "persona": persona,
                            "suspense_retention": self._clamp(parsed.get("suspenseRetention", 50), 0, 100),
                            "thrill_score": self._clamp(parsed.get("thrillScore", 50), 0, 100),
                            "churn_risk": self._clamp(parsed.get("churnRisk", 30), 0, 100),
                            "emotional_resonance": self._clamp(parsed.get("emotionalResonance", 50), 0, 100),
                            "one_line_verdict": parsed.get("oneLineVerdict", ""),
                            "highlights": parsed.get("highlights", []),
                            "pain_points": parsed.get("painPoints", []),
                            "suggestions": parsed.get("suggestions", []),
                            "overall_readability": self._clamp(parsed.get("overallReadability", 50), 0, 100),
                            "chapter_hook_strength": parsed.get("chapterHookStrength", "medium"),
                            "pacing_verdict": parsed.get("pacingVerdict", ""),
                            "created_at": self._now(),
                        }
                        feedbacks.append(feedback)
            except Exception as e:
                logger.warning(f"Reader simulation failed for persona '{persona}': {e}")

        # 保存反馈
        if novel_id not in self._feedbacks:
            self._feedbacks[novel_id] = []
        self._feedbacks[novel_id].extend(feedbacks)

        return feedbacks

    async def list_feedbacks(self, user_id: str, novel_id: str,
                              chapter_number: Optional[int] = None) -> List[Dict]:
        feedbacks = self._feedbacks.get(novel_id, [])
        if chapter_number is not None:
            feedbacks = [f for f in feedbacks if f["chapter_number"] == chapter_number]
        feedbacks.sort(key=lambda f: (f["chapter_number"], f["created_at"]), reverse=True)
        return feedbacks

    @staticmethod
    def _clamp(val: float, lo: float, hi: float) -> float:
        return max(lo, min(hi, float(val)))


# 全局单例
_reader_service: Optional[ReaderService] = None


def get_reader_service() -> ReaderService:
    global _reader_service
    if _reader_service is None:
        _reader_service = ReaderService()
    return _reader_service
