"""
Voice Service — 风格指纹 & 漂移检测
Port from: cdzl-plotpilot/src/modules/voice/voice.service.ts
"""
import json
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any

from application.interfaces import IDatabaseClient

logger = logging.getLogger(__name__)

# 指纹指标
FINGERPRINT_METRICS = [
    "avg_sentence_length",
    "vocab_diversity",
    "dialogue_ratio",
    "avg_paragraph_length",
    "adverb_frequency",
    "passive_voice_ratio",
    "sentiment_variance",
]


class VoiceService:
    """风格指纹与漂移检测服务"""

    def __init__(self, db: IDatabaseClient = None, llm_service=None):
        self.db = db
        self.llm = llm_service

    async def _check_novel(self, novel_id: str, user_id: str) -> Optional[Dict]:
        novel = await self._db_find_one("novels", {"id": novel_id, "user_id": user_id})
        if not novel:
            raise ValueError("Novel not found")
        return novel

    # ========================================================================
    # Voice Samples CRUD
    # ========================================================================

    async def list_samples(self, user_id: str, novel_id: str) -> List[Dict]:
        await self._check_novel(novel_id, user_id)
        return await self._db_find(
            "voice_samples",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="created_at DESC",
        )

    async def create_sample(self, user_id: str, novel_id: str, data: Dict) -> Dict:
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
            "tags": json.dumps(data.get("tags", [])) if isinstance(data.get("tags"), list) else data.get("tags", "[]"),
            "created_at": now,
            "updated_at": now,
        }
        await self._db_insert("voice_samples", entity)
        return entity

    async def delete_sample(self, user_id: str, novel_id: str, sample_id: str) -> Dict:
        await self._check_novel(novel_id, user_id)
        sample = await self._db_find_one("voice_samples", {"id": sample_id, "novel_id": novel_id, "user_id": user_id})
        if not sample:
            raise ValueError("Voice sample not found")
        await self._db_delete("voice_samples", {"id": sample_id})
        return {"deleted": True}

    # ========================================================================
    # Voice Fingerprint
    # ========================================================================

    async def get_latest_fingerprint(self, user_id: str, novel_id: str) -> Optional[Dict]:
        await self._check_novel(novel_id, user_id)
        results = await self._db_find(
            "voice_fingerprints",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="generated_at DESC",
        )
        return results[0] if results else None

    async def generate_fingerprint(self, user_id: str, novel_id: str, data: Dict) -> Dict:
        """生成风格指纹"""
        await self._check_novel(novel_id, user_id)

        # 获取样本文本
        sample_ids = data.get("sample_ids", "")
        if sample_ids:
            ids = [s.strip() for s in sample_ids.split(",")]
            samples = await self._db_find("voice_samples", {"id": ("in", ids), "novel_id": novel_id, "user_id": user_id})
        else:
            samples = await self._db_find("voice_samples", {"novel_id": novel_id, "user_id": user_id})

        if not samples:
            raise ValueError("No voice samples found")

        # 合并文本
        combined_text = "\n\n".join(s.get("content", "") for s in samples)

        # 计算指标
        metrics = self._compute_metrics(combined_text)

        # 如果 LLM 可用，做深度分析
        baseline_style = ""
        if self.llm:
            try:
                baseline_style = await self._llm_analyze_style(combined_text)
            except Exception as e:
                logger.warning(f"LLM style analysis failed: {e}")

        now = self._now()
        fingerprint = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "metrics": json.dumps(metrics),
            "baseline_style": baseline_style,
            "sample_count": len(samples),
            "generated_at": now,
            "created_at": now,
        }
        await self._db_insert("voice_fingerprints", fingerprint)
        return fingerprint

    def _compute_metrics(self, text: str) -> Dict[str, float]:
        """计算文本风格指标"""
        if not text.strip():
            return {m: 0.0 for m in FINGERPRINT_METRICS}

        sentences = [s.strip() for s in text.replace("！", "。").replace("？", "。").replace("……", "。").split("。") if s.strip()]
        words = list(text.replace("\n", " ").replace("  ", " "))

        # 平均句长（字符数/句）
        avg_sentence_length = sum(len(s) for s in sentences) / len(sentences) if sentences else 0

        # 词汇多样性（unique chars / total chars）
        unique_chars = len(set(c for c in text if c.strip()))
        total_chars = len([c for c in text if c.strip()])
        vocab_diversity = unique_chars / total_chars if total_chars > 0 else 0

        # 对话比例
        dialogue_chars = 0
        in_dialogue = False
        for c in text:
            if c in '"「『':
                in_dialogue = True
            elif c in '"」』':
                in_dialogue = False
            if in_dialogue and c.strip():
                dialogue_chars += 1
        dialogue_ratio = dialogue_chars / total_chars if total_chars > 0 else 0

        # 平均段长
        paragraphs = [p.strip() for p in text.split("\n") if p.strip()]
        avg_paragraph_length = sum(len(p) for p in paragraphs) / len(paragraphs) if paragraphs else 0

        # 副词频率（简单统计常见副词）
        common_adverbs = ["地", "得", "很", "非常", "十分", "极其", "尤其", "格外", "特别"]
        adverb_count = sum(text.count(adv) for adv in common_adverbs)
        adverb_frequency = adverb_count / total_chars if total_chars > 0 else 0

        # 被动语态比例
        passive_indicators = ["被", "给", "让", "叫", "受"]
        passive_count = sum(text.count(p) for p in passive_indicators)
        passive_voice_ratio = passive_count / len(sentences) if sentences else 0

        # 情感方差（简化：感叹号/问号频率）
        emotion_marks = text.count("！") + text.count("？") + text.count("!")
        sentiment_variance = emotion_marks / len(sentences) if sentences else 0

        return {
            "avg_sentence_length": round(avg_sentence_length, 2),
            "vocab_diversity": round(vocab_diversity, 4),
            "dialogue_ratio": round(dialogue_ratio, 4),
            "avg_paragraph_length": round(avg_paragraph_length, 2),
            "adverb_frequency": round(adverb_frequency, 4),
            "passive_voice_ratio": round(passive_voice_ratio, 4),
            "sentiment_variance": round(sentiment_variance, 4),
        }

    async def _llm_analyze_style(self, text: str) -> str:
        """LLM 深度风格分析"""
        prompt = f"""分析以下文本的写作风格特征，给出简短描述（2-3句话）：

{text[:2000]}

描述要点：语言风格（简洁/华丽/平实）、句式特点（长短句偏好）、叙事视角倾向。"""
        if self.llm:
            result = await self.llm.generate(prompt)
            return result.strip()
        return ""

    # ========================================================================
    # Style Drift
    # ========================================================================

    async def score_chapter_style(self, user_id: str, novel_id: str, chapter_id: str) -> Dict:
        """对单章进行风格评分 + 漂移检测"""
        await self._check_novel(novel_id, user_id)

        # 获取最新指纹作为基线
        baseline = await self.get_latest_fingerprint(user_id, novel_id)
        baseline_metrics = {}
        if baseline:
            baseline_metrics = json.loads(baseline.get("metrics", "{}"))

        # 获取章节内容
        chapter = await self._db_find_one("chapters", {"id": chapter_id, "novel_id": novel_id})
        chapter_text = chapter.get("content", "") if chapter else ""

        # 计算章节指标
        chapter_metrics = self._compute_metrics(chapter_text)

        # 计算漂移分数
        drift_score = 0.0
        drift_details = {}
        if baseline_metrics:
            diffs = {}
            for metric in FINGERPRINT_METRICS:
                base_val = baseline_metrics.get(metric, 0)
                chap_val = chapter_metrics.get(metric, 0)
                if base_val > 0:
                    diff = abs(chap_val - base_val) / base_val
                else:
                    diff = 0
                diffs[metric] = round(diff, 4)
            drift_score = round(sum(diffs.values()) / len(diffs), 4)
            drift_details = diffs

        now = self._now()
        score = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "novel_id": novel_id,
            "chapter_id": chapter_id,
            "chapter_metrics": json.dumps(chapter_metrics),
            "baseline_metrics": json.dumps(baseline_metrics),
            "drift_score": drift_score,
            "drift_details": json.dumps(drift_details),
            "is_anomaly": drift_score > 0.3,
            "created_at": now,
        }
        await self._db_insert("style_scores", score)
        return score

    async def get_chapter_scores(self, user_id: str, novel_id: str) -> List[Dict]:
        """获取章节风格评分列表"""
        await self._check_novel(novel_id, user_id)
        return await self._db_find(
            "style_scores",
            {"novel_id": novel_id, "user_id": user_id},
            order_by="created_at DESC",
        )

    async def get_drift_report(self, user_id: str, novel_id: str) -> Dict:
        """生成风格漂移报告"""
        scores = await self.get_chapter_scores(user_id, novel_id)
        if not scores:
            return {
                "novel_id": novel_id,
                "total_chapters_scored": 0,
                "avg_drift": 0,
                "anomaly_count": 0,
                "anomalies": [],
                "summary": "暂无风格评分数据",
            }

        drift_values = [s.get("drift_score", 0) for s in scores]
        avg_drift = sum(drift_values) / len(drift_values) if drift_values else 0
        anomalies = [s for s in scores if s.get("is_anomaly")]

        return {
            "novel_id": novel_id,
            "total_chapters_scored": len(scores),
            "avg_drift": round(avg_drift, 4),
            "anomaly_count": len(anomalies),
            "anomalies": [{
                "chapter_id": a.get("chapter_id"),
                "drift_score": a.get("drift_score"),
                "scored_at": a.get("created_at"),
            } for a in anomalies],
            "summary": f"共评分 {len(scores)} 章，平均漂移 {avg_drift:.2%}，{len(anomalies)} 章异常" if avg_drift else "",
        }

    # ========================================================================
    # DB helpers
    # ========================================================================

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

    async def _db_delete(self, table: str, where: Dict) -> None:
        if self.db:
            await self.db.delete(table, where)

    @staticmethod
    def _now() -> str:
        return datetime.now(timezone.utc).isoformat()
