"""
风格分析服务 (P1)
- 风格基线构建（前N章提取）
- 单章风格分析（LLM + 纯统计降级）
- 风格漂移检测（LLM + 规则降级）
- 风格一致性报告（全小说趋势分析）

迁移自 cdzl-plotpilot: src/modules/chapters/style-analyzer.service.ts
"""
import json
import logging
import math
import re
from typing import List, Optional, Dict, Any

from services.llm_service import llm_service

logger = logging.getLogger(__name__)

# ==================== LLM Prompts ====================

STYLE_ANALYSIS_SYSTEM = """你是一位文学风格分析师。请分析以下小说章节的风格特征。

分析维度：
1. 平均句长（字符数）
2. 平均段落长度（字符数）
3. 词汇丰富度（0-100）
4. 对话占比（%）
5. 描写占比（%）
6. 情感基调
7. 叙事节奏

只返回 JSON：
{
  "avgSentenceLength": 25,
  "avgParagraphLength": 120,
  "vocabularyRichness": 75,
  "dialogueRatio": 35,
  "descriptionRatio": 40,
  "sentimentTone": "dark|light|neutral|melancholic|humorous|tense",
  "pacing": "slow|moderate|fast|varied",
  "commonPhrases": ["短语1", "短语2"],
  "writingStyle": "简洁|华丽|口语化|文学性|混合"
}"""

STYLE_DRIFT_SYSTEM = """你是一位文学风格分析师。请比较新章节的风格与基线风格。

分析每个维度的偏离程度，判断是否存在风格漂移。

只返回 JSON：
{
  "driftDetected": true,
  "driftScore": 35,
  "driftedDimensions": ["sentenceLength", "dialogueRatio"],
  "suggestions": ["建议增加对话比例", "建议缩短句子长度"]
}"""


class StyleProfile:
    """风格画像"""
    def __init__(
        self,
        avgSentenceLength: int = 25,
        avgParagraphLength: int = 120,
        vocabularyRichness: int = 65,
        dialogueRatio: int = 35,
        descriptionRatio: int = 40,
        sentimentTone: str = "neutral",
        pacing: str = "moderate",
        commonPhrases: Optional[List[str]] = None,
        writingStyle: str = "混合",
    ):
        self.avgSentenceLength = avgSentenceLength
        self.avgParagraphLength = avgParagraphLength
        self.vocabularyRichness = vocabularyRichness
        self.dialogueRatio = dialogueRatio
        self.descriptionRatio = descriptionRatio
        self.sentimentTone = sentimentTone
        self.pacing = pacing
        self.commonPhrases = commonPhrases or []
        self.writingStyle = writingStyle

    def to_dict(self) -> dict:
        return {
            "avgSentenceLength": self.avgSentenceLength,
            "avgParagraphLength": self.avgParagraphLength,
            "vocabularyRichness": self.vocabularyRichness,
            "dialogueRatio": self.dialogueRatio,
            "descriptionRatio": self.descriptionRatio,
            "sentimentTone": self.sentimentTone,
            "pacing": self.pacing,
            "commonPhrases": self.commonPhrases,
            "writingStyle": self.writingStyle,
        }


class StyleDriftResult:
    """风格漂移检测结果"""
    def __init__(
        self,
        driftDetected: bool = False,
        driftScore: int = 0,
        driftedDimensions: Optional[List[str]] = None,
        suggestions: Optional[List[str]] = None,
    ):
        self.driftDetected = driftDetected
        self.driftScore = driftScore
        self.driftedDimensions = driftedDimensions or []
        self.suggestions = suggestions or []

    def to_dict(self) -> dict:
        return {
            "driftDetected": self.driftDetected,
            "driftScore": self.driftScore,
            "driftedDimensions": self.driftedDimensions,
            "suggestions": self.suggestions,
        }


class StyleAnalyzerService:
    """风格分析服务 — 基线构建 + 漂移检测 + 趋势报告"""

    # ==================== 公开方法 ====================

    async def build_style_baseline(
        self,
        chapters: List[dict],
        model: Optional[str] = None,
    ) -> StyleProfile:
        """建立小说的风格基线（从前 N 章提取）

        Args:
            chapters: 章节列表，每章含 {number, content} 字段
        """
        if not chapters:
            return self._get_default_profile()

        # 取前 3 章，合并内容（最多 8000 字）
        combined = "\n\n".join(
            (ch.get("content") or "")[:3000] for ch in chapters[:3]
        )[:8000]

        if not combined.strip():
            return self._get_default_profile()

        return await self._analyze_style_internal(combined, model)

    async def analyze_chapter_style(
        self,
        content: str,
        model: Optional[str] = None,
    ) -> StyleProfile:
        """分析单章风格"""
        if not content or not content.strip():
            return self._get_default_profile()
        return await self._analyze_style_internal(content[:6000], model)

    async def detect_style_drift(
        self,
        content: str,
        baseline: StyleProfile,
        model: Optional[str] = None,
    ) -> StyleDriftResult:
        """检测风格漂移（LLM + 规则降级）"""
        if not content or not content.strip():
            return StyleDriftResult()

        try:
            result = await llm_service.generate(
                prompt_node_key="style_analyzer.detect_drift",
                input_params={
                    "systemPrompt": STYLE_DRIFT_SYSTEM,
                    "userPrompt": json.dumps({
                        "baseline": baseline.to_dict(),
                        "chapter_content": content[:5000],
                    }, ensure_ascii=False),
                    "temperature": 0.2,
                    "maxTokens": 800,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(result["text"])
            return StyleDriftResult(
                driftDetected=parsed.get("driftDetected", False),
                driftScore=parsed.get("driftScore", 0),
                driftedDimensions=parsed.get("driftedDimensions", []),
                suggestions=parsed.get("suggestions", []),
            )
        except Exception as e:
            logger.warning(f"Style drift LLM detection failed: {e}")

        # 降级：基于简单统计的漂移检测
        return self._simple_drift_detection(content, baseline)

    async def get_style_report(
        self,
        chapters: List[dict],
        model: Optional[str] = None,
    ) -> dict:
        """获取完整风格一致性报告

        Args:
            chapters: 章节列表，每章含 {number, content} 字段
        """
        if not chapters:
            return self._empty_report()

        baseline = await self.build_style_baseline(chapters, model)

        chapter_results = []
        for ch in chapters:
            drift = await self.detect_style_drift(
                ch.get("content") or "", baseline, model
            )
            chapter_results.append({
                "chapterNumber": ch.get("number", 0),
                "driftScore": drift.driftScore,
                "hasDrift": drift.driftDetected,
            })

        overall_drift = (
            round(sum(c["driftScore"] for c in chapter_results) / len(chapter_results))
            if chapter_results else 0
        )

        # 趋势判断：比较前 50% 和后 50% 的平均值
        trend = "stable"
        if len(chapter_results) >= 4:
            half = len(chapter_results) // 2
            first_half_avg = sum(c["driftScore"] for c in chapter_results[:half]) / half
            second_half_avg = sum(c["driftScore"] for c in chapter_results[half:]) / (len(chapter_results) - half)
            if second_half_avg > first_half_avg + 5:
                trend = "diverging"
            elif second_half_avg < first_half_avg - 5:
                trend = "converging"

        return {
            "baseline": baseline.to_dict(),
            "chapters": chapter_results,
            "overallDrift": overall_drift,
            "trend": trend,
        }

    # ==================== 私有方法 ====================

    async def _analyze_style_internal(
        self, content: str, model: Optional[str] = None
    ) -> StyleProfile:
        """LLM 风格分析 + 本地统计降级"""
        try:
            result = await llm_service.generate(
                prompt_node_key="style_analyzer.analyze",
                input_params={
                    "systemPrompt": STYLE_ANALYSIS_SYSTEM,
                    "userPrompt": content[:6000],
                    "temperature": 0.2,
                    "maxTokens": 800,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )
            parsed = json.loads(result["text"])
            return StyleProfile(
                avgSentenceLength=parsed.get("avgSentenceLength", 20),
                avgParagraphLength=parsed.get("avgParagraphLength", 100),
                vocabularyRichness=parsed.get("vocabularyRichness", 60),
                dialogueRatio=parsed.get("dialogueRatio", 30),
                descriptionRatio=parsed.get("descriptionRatio", 40),
                sentimentTone=parsed.get("sentimentTone", "neutral"),
                pacing=parsed.get("pacing", "moderate"),
                commonPhrases=parsed.get("commonPhrases", []),
                writingStyle=parsed.get("writingStyle", "混合"),
            )
        except Exception as e:
            logger.warning(f"Style analysis LLM failed: {e}")

        return self._local_style_analysis(content)

    def _local_style_analysis(self, content: str) -> StyleProfile:
        """本地风格分析（纯统计，不依赖 LLM）"""
        # 句子统计
        sentences = [s for s in re.split(r'[。！？.!?]', content) if s.strip()]
        avg_sentence_len = (
            round(sum(len(s) for s in sentences) / len(sentences))
            if sentences else 20
        )

        # 段落统计
        paragraphs = [p for p in content.split("\n\n") if p.strip()]
        avg_paragraph_len = (
            round(sum(len(p) for p in paragraphs) / len(paragraphs))
            if paragraphs else 100
        )

        # 词汇丰富度
        words = [w for w in re.findall(r'[\u4e00-\u9fa5a-zA-Z]+', content) if w.strip()]
        unique_words = set(words)
        vocab_richness = (
            round((len(unique_words) / len(words)) * 100)
            if words else 60
        )

        # 对话占比
        dialogue_matches = re.findall(r'["""].*?["""]|「.*?」|\'.*?\'', content)
        dialogue_ratio = (
            round((sum(len(m) for m in dialogue_matches) / len(content)) * 100)
            if content else 30
        )

        return StyleProfile(
            avgSentenceLength=avg_sentence_len,
            avgParagraphLength=avg_paragraph_len,
            vocabularyRichness=min(100, vocab_richness),
            dialogueRatio=min(100, dialogue_ratio),
            descriptionRatio=max(0, 100 - dialogue_ratio - 20),
            sentimentTone="neutral",
            pacing="moderate",
            commonPhrases=[],
            writingStyle="混合",
        )

    def _simple_drift_detection(
        self, content: str, baseline: StyleProfile
    ) -> StyleDriftResult:
        """简单漂移检测（不依赖 LLM 的规则方法）"""
        if not content:
            return StyleDriftResult()

        # 计算当前内容的统计特征
        sentences = [s for s in re.split(r'[。！？.!?]', content) if s.strip()]
        avg_sentence_len = (
            sum(len(s) for s in sentences) / len(sentences)
            if sentences else 0
        )

        drift_dimensions = []
        drift_score = 0

        # 句长漂移
        if abs(avg_sentence_len - baseline.avgSentenceLength) > 15:
            drift_dimensions.append("sentenceLength")
            drift_score += 30

        # 对话占比漂移
        dialogue_matches = re.findall(r'["""].*?["""]|「.*?」|\'.*?\'', content)
        dialogue_ratio = (
            (sum(len(m) for m in dialogue_matches) / len(content)) * 100
            if content else 0
        )
        if abs(dialogue_ratio - baseline.dialogueRatio) > 20:
            drift_dimensions.append("dialogueRatio")
            drift_score += 25

        # 段落长度漂移
        paragraphs = [p for p in content.split("\n\n") if p.strip()]
        avg_paragraph_len = (
            sum(len(p) for p in paragraphs) / len(paragraphs)
            if paragraphs else 0
        )
        if abs(avg_paragraph_len - baseline.avgParagraphLength) > 50:
            drift_dimensions.append("paragraphLength")
            drift_score += 20

        # 生成建议
        suggestions = []
        if "sentenceLength" in drift_dimensions:
            if avg_sentence_len > baseline.avgSentenceLength:
                suggestions.append("句子偏长，建议适当缩短以保持节奏一致")
            else:
                suggestions.append("句子偏短，建议增加细节描写")
        if "dialogueRatio" in drift_dimensions:
            if dialogue_ratio > baseline.dialogueRatio:
                suggestions.append("对话占比偏高，建议增加叙述性描写")
            else:
                suggestions.append("对话占比偏低，建议增加人物互动")

        return StyleDriftResult(
            driftDetected=drift_score > 30,
            driftScore=drift_score,
            driftedDimensions=drift_dimensions,
            suggestions=suggestions,
        )

    def _get_default_profile(self) -> StyleProfile:
        return StyleProfile(
            avgSentenceLength=25,
            avgParagraphLength=120,
            vocabularyRichness=65,
            dialogueRatio=35,
            descriptionRatio=40,
            sentimentTone="neutral",
            pacing="moderate",
            commonPhrases=[],
            writingStyle="混合",
        )

    def _empty_report(self) -> dict:
        return {
            "baseline": self._get_default_profile().to_dict(),
            "chapters": [],
            "overallDrift": 0,
            "trend": "stable",
        }


# 全局单例
style_analyzer_service = StyleAnalyzerService()
