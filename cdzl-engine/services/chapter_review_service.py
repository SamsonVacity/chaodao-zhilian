"""
章节评审服务 (P1)
- 7 维度综合评审（LLM）
- 叙事一致性检查（LLM）
- 修改建议生成（规则）

迁移自 cdzl-plotpilot: src/modules/chapters/chapter-review.service.ts
"""
import json
import logging
from typing import List, Optional, Dict, Any

from services.llm_service import llm_service

logger = logging.getLogger(__name__)

# ==================== LLM Prompts ====================

REVIEW_SYSTEM_PROMPT = """你是一位资深的小说编辑。请评审以下章节，从多个维度打分并提供改进建议。

评审维度（每项 0-100）：
1. plot: 情节推进是否有力
2. character: 角色塑造是否鲜明
3. pacing: 节奏把控是否得当
4. dialogue: 对话是否自然
5. description: 描写是否生动
6. consistency: 与前文设定是否一致
7. engagement: 阅读吸引力

只返回 JSON：
{
  "overallScore": 75,
  "dimensions": {
    "plot": 70, "character": 80, "pacing": 65, "dialogue": 75,
    "description": 80, "consistency": 85, "engagement": 70
  },
  "strengths": ["优点1", "优点2"],
  "weaknesses": ["缺点1", "缺点2"],
  "suggestions": ["改进建议1", "改进建议2"]
}"""

CONSISTENCY_SYSTEM_PROMPT = """你是一位小说一致性检查专家。请检查本章节是否与前文设定存在矛盾。

检查项：
1. 角色行为是否与其性格设定一致
2. 世界观设定是否前后一致
3. 时间线是否有矛盾
4. 情节是否与已建立的事实冲突

只返回 JSON：
{
  "consistent": true,
  "issues": [
    {
      "type": "character|world|timeline|plot",
      "description": "问题描述",
      "severity": "minor|major|critical"
    }
  ]
}"""


class ChapterReviewResult:
    """章节评审结果"""
    def __init__(
        self,
        overallScore: int = 50,
        dimensions: Optional[Dict[str, int]] = None,
        strengths: Optional[List[str]] = None,
        weaknesses: Optional[List[str]] = None,
        suggestions: Optional[List[str]] = None,
        passed: Optional[bool] = None,
    ):
        self.overallScore = overallScore
        self.dimensions = dimensions or {
            "plot": 50, "character": 50, "pacing": 50,
            "dialogue": 50, "description": 50, "consistency": 50, "engagement": 50,
        }
        self.strengths = strengths or []
        self.weaknesses = weaknesses or []
        self.suggestions = suggestions or []
        self.passed = passed if passed is not None else overallScore >= 60

    def to_dict(self) -> dict:
        return {
            "overallScore": self.overallScore,
            "dimensions": self.dimensions,
            "strengths": self.strengths,
            "weaknesses": self.weaknesses,
            "suggestions": self.suggestions,
            "passed": self.passed,
        }


class ConsistencyCheckResult:
    """一致性检查结果"""
    def __init__(
        self,
        consistent: bool = True,
        issues: Optional[List[dict]] = None,
    ):
        self.consistent = consistent
        self.issues = issues or []

    def to_dict(self) -> dict:
        return {
            "consistent": self.consistent,
            "issues": self.issues,
        }


class RevisionSuggestion:
    """修改建议"""
    def __init__(
        self,
        type: str = "rewrite",
        target: str = "",
        suggestion: str = "",
        priority: str = "medium",
    ):
        self.type = type
        self.target = target
        self.suggestion = suggestion
        self.priority = priority

    def to_dict(self) -> dict:
        return {
            "type": self.type,
            "target": self.target,
            "suggestion": self.suggestion,
            "priority": self.priority,
        }


class ChapterReviewService:
    """章节评审服务 — 综合评审 + 一致性检查 + 修改建议"""

    # ==================== 公开方法 ====================

    async def review_chapter(
        self,
        content: str,
        title: str = "",
        chapter_number: int = 0,
        context: Optional[str] = None,
        model: Optional[str] = None,
    ) -> ChapterReviewResult:
        """综合评审章节

        Args:
            content: 章节文本
            title: 章节标题
            chapter_number: 章节编号
            context: 小说上下文（角色、世界观、活跃伏笔等）
        """
        if not content or not content.strip():
            return self._get_default_review()

        try:
            user_prompt = json.dumps({
                "chapter_title": title,
                "chapter_number": chapter_number,
                "content": content[:6000],
                "novel_context": context or "{}",
            }, ensure_ascii=False)

            result = await llm_service.generate(
                prompt_node_key="chapter_review.review",
                input_params={
                    "systemPrompt": REVIEW_SYSTEM_PROMPT,
                    "userPrompt": user_prompt,
                    "temperature": 0.3,
                    "maxTokens": 1500,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )

            parsed = json.loads(result["text"])
            return ChapterReviewResult(
                overallScore=parsed.get("overallScore", 50),
                dimensions=parsed.get("dimensions", {}),
                strengths=parsed.get("strengths", []),
                weaknesses=parsed.get("weaknesses", []),
                suggestions=parsed.get("suggestions", []),
            )
        except Exception as e:
            logger.warning(f"Chapter review LLM failed: {e}")

        return self._get_default_review()

    async def check_consistency(
        self,
        content: str,
        context: Optional[str] = None,
        model: Optional[str] = None,
    ) -> ConsistencyCheckResult:
        """检查叙事一致性

        Args:
            content: 章节文本
            context: 前文上下文（角色设定、世界观、时间线等）
        """
        if not content or not content.strip():
            return ConsistencyCheckResult()

        try:
            user_prompt = json.dumps({
                "chapter_content": content[:5000],
                "context": context or "{}",
            }, ensure_ascii=False)

            result = await llm_service.generate(
                prompt_node_key="chapter_review.check_consistency",
                input_params={
                    "systemPrompt": CONSISTENCY_SYSTEM_PROMPT,
                    "userPrompt": user_prompt,
                    "temperature": 0.2,
                    "maxTokens": 1000,
                    "responseFormat": {"type": "json_object"},
                },
                model=model,
                response_format={"type": "json_object"},
            )

            parsed = json.loads(result["text"])
            return ConsistencyCheckResult(
                consistent=parsed.get("consistent", True),
                issues=parsed.get("issues", []),
            )
        except Exception as e:
            logger.warning(f"Consistency check LLM failed: {e}")

        return ConsistencyCheckResult()

    def suggest_revisions(
        self,
        chapter_number: int,
        review: ChapterReviewResult,
    ) -> List[RevisionSuggestion]:
        """基于评审结果生成修改建议（纯规则，不依赖 LLM）"""
        suggestions: List[RevisionSuggestion] = []

        if review.dimensions.get("plot", 50) < 50:
            suggestions.append(RevisionSuggestion(
                type="expand",
                target=f"第{chapter_number}章 情节",
                suggestion="情节推进不足，建议增加关键事件或转折点",
                priority="high",
            ))

        if review.dimensions.get("pacing", 50) < 50:
            suggestions.append(RevisionSuggestion(
                type="restructure",
                target=f"第{chapter_number}章 节奏",
                suggestion="节奏偏慢，建议压缩冗余段落或增加场景切换",
                priority="medium",
            ))

        if review.dimensions.get("dialogue", 50) < 50:
            suggestions.append(RevisionSuggestion(
                type="rewrite",
                target=f"第{chapter_number}章 对话",
                suggestion="对话不够自然，建议加入更多口语化表达和潜台词",
                priority="medium",
            ))

        if review.dimensions.get("consistency", 50) < 60:
            suggestions.append(RevisionSuggestion(
                type="rewrite",
                target=f"第{chapter_number}章 一致性",
                suggestion="存在与前文设定的矛盾，请检查角色行为和世界观一致性",
                priority="high",
            ))

        if review.dimensions.get("description", 50) < 40:
            suggestions.append(RevisionSuggestion(
                type="expand",
                target=f"第{chapter_number}章 描写",
                suggestion="描写不够生动，建议增加感官细节和环境渲染",
                priority="low",
            ))

        return suggestions

    async def full_review(
        self,
        content: str,
        title: str = "",
        chapter_number: int = 0,
        context: Optional[str] = None,
        model: Optional[str] = None,
    ) -> dict:
        """完整评审流程：评审 + 一致性 + 修改建议"""
        review = await self.review_chapter(content, title, chapter_number, context, model)
        consistency = await self.check_consistency(content, context, model)
        revisions = self.suggest_revisions(chapter_number, review)

        return {
            "review": review.to_dict(),
            "consistency": consistency.to_dict(),
            "revisions": [r.to_dict() for r in revisions],
        }

    def _get_default_review(self) -> ChapterReviewResult:
        return ChapterReviewResult(
            overallScore=50,
            dimensions={"plot": 50, "character": 50, "pacing": 50, "dialogue": 50, "description": 50, "consistency": 50, "engagement": 50},
            strengths=[],
            weaknesses=["无法评审（内容为空或分析失败）"],
            suggestions=[],
            passed=False,
        )


# 全局单例
chapter_review_service = ChapterReviewService()
