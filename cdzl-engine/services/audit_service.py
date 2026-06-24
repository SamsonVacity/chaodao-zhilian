"""
Audit Service — 审计系统服务

从 audit_router 提取的独立服务层，支持：
- 完整审计（5 维度综合评估）
- AI 写作检测
- 陈词滥调扫描（规则 + LLM 双层）
- 冲突诊断
- 改进计划生成
"""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from services.llm_service import llm_service

logger = logging.getLogger(__name__)


# ============================================================================
# 数据类
# ============================================================================

@dataclass
class ProseQuality:
    """散文质量"""
    score: float = 0.0
    issues: List[str] = field(default_factory=list)


@dataclass
class CharacterConsistency:
    """角色一致性"""
    score: float = 0.0
    issues: List[str] = field(default_factory=list)


@dataclass
class PlotCoherence:
    """情节连贯性"""
    score: float = 0.0
    issues: List[str] = field(default_factory=list)


@dataclass
class Pacing:
    """节奏"""
    score: float = 0.0
    issues: List[str] = field(default_factory=list)


@dataclass
class AuditResult:
    """完整审计结果"""
    overall_score: float = 0.0
    prose_quality: ProseQuality = field(default_factory=ProseQuality)
    character_consistency: CharacterConsistency = field(default_factory=CharacterConsistency)
    plot_coherence: PlotCoherence = field(default_factory=PlotCoherence)
    pacing: Pacing = field(default_factory=Pacing)
    suggestions: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return {
            "overall_score": self.overall_score,
            "prose_quality": {
                "score": self.prose_quality.score,
                "issues": self.prose_quality.issues,
            },
            "character_consistency": {
                "score": self.character_consistency.score,
                "issues": self.character_consistency.issues,
            },
            "plot_coherence": {
                "score": self.plot_coherence.score,
                "issues": self.plot_coherence.issues,
            },
            "pacing": {
                "score": self.pacing.score,
                "issues": self.pacing.issues,
            },
            "suggestions": self.suggestions,
        }


@dataclass
class AntiAIResult:
    """AI 写作检测结果"""
    ai_probability: float = 0.0
    flagged_phrases: List[str] = field(default_factory=list)
    style_markers: Dict[str, str] = field(default_factory=dict)
    human_score: float = 100.0

    def to_dict(self) -> Dict:
        return {
            "ai_probability": self.ai_probability,
            "flagged_phrases": self.flagged_phrases,
            "style_markers": self.style_markers,
            "human_score": self.human_score,
        }


@dataclass
class ClicheResult:
    """陈词滥调扫描结果"""
    cliches: List[Dict] = field(default_factory=list)
    cliche_density: str = "低"

    def to_dict(self) -> Dict:
        return {
            "cliches": self.cliches,
            "cliche_density": self.cliche_density,
        }


@dataclass
class ConflictDiagnostic:
    """冲突诊断结果"""
    conflicts_found: List[Dict] = field(default_factory=list)
    resolution_quality: float = 0.0
    tension_score: float = 0.0

    def to_dict(self) -> Dict:
        return {
            "conflicts_found": self.conflicts_found,
            "resolution_quality": self.resolution_quality,
            "tension_score": self.tension_score,
        }


@dataclass
class ImprovementPlan:
    """改进计划"""
    action_items: List[Dict] = field(default_factory=list)
    overall_assessment: str = ""

    def to_dict(self) -> Dict:
        return {
            "action_items": self.action_items,
            "overall_assessment": self.overall_assessment,
        }


# ============================================================================
# 规则级陈词滥调库
# ============================================================================

KNOWN_CLICHES = [
    # 网文俗套
    (r"不[觉觉][得得]", "弱化表达俗套", "建议改为更坚定的语气"),
    (r"嘴角[微微]?上扬", "陈词滥调-表情描写", "建议用更具体的面部描写替代"),
    (r"眼神[一]?[凛凝][重然]", "陈词滥调-眼神描写", "建议用行为暗示情绪"),
    (r"心中[一]?[凛惊震]|心头[一]?[震颤]", "陈词滥调-心理描写", "建议用具体心理活动替代"),
    (r"冷笑[一]?声|冷哼[一]?声", "陈词滥调-态度表达", "建议用行为/对话替代"),
    (r"深吸[一]?[口]?气|倒吸[一]?[口]?[凉冷]气", "陈词滥调-动作描写", "建议用更独特的生理反应替代"),
    (r"不由[得自][主地]", "陈词滥调-不由自主", "建议直接描述行为"),
    (r"[微微]?[一]?愣|[微微一]?怔", "陈词滥调-反应描写", "建议用更具体的行为反应替代"),
    (r"眼中[闪过]?[一]?[丝抹][精寒异]?[光芒]", "陈词滥调-眼神描写", "建议用行为或环境烘托"),
    (r"嘴角[泛起]?[一]?[丝抹]?[苦冷]?笑", "陈词滥调-表情描写", "建议用动作链替代"),
    (r"浑[身]?[一]?[震颤抖]|身[体躯]?[一]?[震颤]", "陈词滥调-身体反应", "建议用更细致的生理描写"),
    (r"说时迟那时快", "陈词滥调-时间过渡", "建议直接切换场景"),
    (r"一股[暖寒]流|一股[无强]?[名比]的", "陈词滥调-感受描写", "建议用具象化描写"),
    (r"话[音声]?[刚落未]?落", "陈词滥调-对话过渡", "建议用动作链衔接"),
    (r"猛[地然]?[抬转]头|霍然|蓦然|陡然", "陈词滥调-副词堆砌", "建议直接描述动作"),
    (r"一言不发|一言难尽", "陈词滥调-成语套用", "建议用具体行为描写"),
    (r"不知[不觉]?|不知不觉[地间中]", "陈词滥调-时间过渡", "建议用更精确的时间标记"),
    (r"心[中里]?暗[暗道想忖]", "陈词滥调-内心独白", "建议改为自由间接引语"),
    (r"一[股阵][强剧猛]?[烈大]的", "陈词滥调-感受修饰", "建议用通感或比喻替代"),
    (r"仿佛|宛如|犹如", "高频比喻词", "建议控制比喻密度"),
]

# AI 写作特征词
AI_MARKER_PATTERNS = [
    (r"总[而]?言之|综上所述|总而言之", "总结性连接词（AI 偏好）"),
    (r"首先.*其次.*最后", "三段式结构（AI 偏好）"),
    (r"不仅.*而且.*更重要的是", "递进式句式（AI 偏好）"),
    (r"在.*的过程中", "冗余句式（AI 偏好）"),
    (r"可以[说认]?为|可以说|可以看出", "模棱表达（AI 偏好）"),
    (r"值得[一]?提的是|值得注意的是", "转折套话（AI 偏好）"),
    (r"此外|另外|除此之外", "堆砌连接词（AI 偏好）"),
    (r"从某种[程意]?[度义]上[来]?[说讲]", "模糊限定（AI 偏好）"),
]


# ============================================================================
# AuditService
# ============================================================================

class AuditService:
    """审计系统服务"""

    async def run_audit(self, novel_id: str, chapter_number: int, chapter_content: str) -> AuditResult:
        """运行完整审计（5 维度）"""
        if not chapter_content.strip():
            return AuditResult(overall_score=0)

        prompt = f"""你是一位专业的小说编辑。请对以下章节进行全面审计。

【章节内容】
{chapter_content[:5000]}

请从以下维度评估（每项 0-100 分）：

1. **散文质量**：语言流畅度、修辞手法、句式多样性
2. **角色一致性**：角色行为是否符合设定、台词是否贴合性格
3. **情节连贯性**：事件因果关系是否清晰、是否有逻辑漏洞
4. **节奏控制**：场景转换是否自然、紧张-松弛交替是否合理

以 JSON 格式返回：
{{
  "overall_score": 0-100,
  "prose_quality": {{"score": 0-100, "issues": ["问题1", "问题2"]}},
  "character_consistency": {{"score": 0-100, "issues": ["问题1"]}},
  "plot_coherence": {{"score": 0-100, "issues": ["问题1"]}},
  "pacing": {{"score": 0-100, "issues": ["问题1"]}},
  "suggestions": ["具体改进建议1", "建议2"]
}}"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            audit = AuditResult(
                overall_score=float(result.get("overall_score", 0)),
                prose_quality=ProseQuality(
                    score=float(result.get("prose_quality", {}).get("score", 0)),
                    issues=result.get("prose_quality", {}).get("issues", []),
                ),
                character_consistency=CharacterConsistency(
                    score=float(result.get("character_consistency", {}).get("score", 0)),
                    issues=result.get("character_consistency", {}).get("issues", []),
                ),
                plot_coherence=PlotCoherence(
                    score=float(result.get("plot_coherence", {}).get("score", 0)),
                    issues=result.get("plot_coherence", {}).get("issues", []),
                ),
                pacing=Pacing(
                    score=float(result.get("pacing", {}).get("score", 0)),
                    issues=result.get("pacing", {}).get("issues", []),
                ),
                suggestions=result.get("suggestions", []),
            )
            return audit
        except Exception as e:
            logger.warning(f"LLM audit failed: {e}")
            return self._audit_rule(chapter_content)

    def _audit_rule(self, content: str) -> AuditResult:
        """规则降级：基于统计的简单审计"""
        clean = content.replace("\n", "").replace(" ", "")
        word_count = len(clean)
        paragraph_count = len([p for p in content.split("\n") if p.strip()])
        avg_para_len = word_count / max(1, paragraph_count)

        issues = []

        # 散文质量
        prose_score = 80.0
        if avg_para_len > 500:
            prose_score -= 10
            issues.append("段落过长，建议拆分")
        if avg_para_len < 30:
            prose_score -= 10
            issues.append("段落过短，建议合并")
        prose_issues = [i for i in issues if "段落" in i]

        # 节奏
        pacing_score = 80.0
        if paragraph_count < 5:
            pacing_score -= 15
            issues.append("段落数过少，节奏可能单调")
        pacing_issues = [i for i in issues if "段落" in i]

        overall = (prose_score * 0.35 + 80 * 0.25 + 80 * 0.25 + pacing_score * 0.15)

        return AuditResult(
            overall_score=round(overall, 1),
            prose_quality=ProseQuality(score=prose_score, issues=prose_issues),
            character_consistency=CharacterConsistency(score=80),
            plot_coherence=PlotCoherence(score=80),
            pacing=Pacing(score=pacing_score, issues=pacing_issues),
            suggestions=["建议使用 LLM 模式进行更全面的审计"] if not prose_issues else [],
        )

    async def detect_anti_ai(self, novel_id: str, chapter_number: int, chapter_content: str) -> AntiAIResult:
        """AI 写作检测（规则 + LLM 双层）"""
        if not chapter_content.strip():
            return AntiAIResult()

        # 第一层：规则匹配
        rule_result = self._detect_ai_rule(chapter_content)

        # 第二层：LLM 深度检测
        try:
            prompt = f"""请分析以下小说文本是否具有 AI 写作特征。

关注：
1. 句式是否过于工整、缺乏变化
2. 段落结构是否过于规律
3. 情感表达是否有层次
4. 是否存在模式化的过渡和连接
5. 描写是否具体生动还是模板化

【文本】
{chapter_content[:3000]}

以 JSON 格式返回：
{{
  "ai_probability": 0-100,
  "flagged_phrases": ["可疑短语列表"],
  "style_markers": {{"repetition": "重复度评估", "formulaic": "公式化程度", "variety": "句式多样性"}},
  "human_score": 0-100
}}"""

            llm_result = await llm_service.structured_json_generate(prompt)
            # 综合规则和 LLM 结果
            ai_prob = max(
                float(llm_result.get("ai_probability", 0)),
                rule_result.ai_probability * 0.4,
            )
            return AntiAIResult(
                ai_probability=min(100, ai_prob),
                flagged_phrases=list(set(
                    rule_result.flagged_phrases + llm_result.get("flagged_phrases", [])
                )),
                style_markers=llm_result.get("style_markers", {}),
                human_score=float(llm_result.get("human_score", 100 - ai_prob)),
            )
        except Exception as e:
            logger.warning(f"LLM anti-ai detection failed: {e}")
            return rule_result

    def _detect_ai_rule(self, content: str) -> AntiAIResult:
        """规则级 AI 特征检测"""
        flagged = []
        ai_score = 0

        for pattern, description in AI_MARKER_PATTERNS:
            matches = re.findall(pattern, content)
            if matches:
                flagged.append(f"{description}（{len(matches)}处）")
                ai_score += min(15, len(matches) * 5)

        # 句式长度方差检测
        sentences = re.split(r'[。！？；\n]', content)
        sentences = [s.strip() for s in sentences if s.strip() and len(s.strip()) > 5]
        if len(sentences) > 5:
            lengths = [len(s) for s in sentences]
            avg_len = sum(lengths) / len(lengths)
            variance = sum((l - avg_len) ** 2 for l in lengths) / len(lengths)
            if variance < 100:  # 方差过小 → 句式过于均匀
                ai_score += 10
                flagged.append("句式长度过于均匀（AI特征）")

        return AntiAIResult(
            ai_probability=min(100, ai_score),
            flagged_phrases=flagged[:10],
            style_markers={"repetition": "规则检测", "formulaic": f"AI特征得分: {ai_score}"},
            human_score=max(0, 100 - ai_score),
        )

    async def scan_cliches(self, novel_id: str, chapter_number: int, chapter_content: str) -> ClicheResult:
        """陈词滥调扫描（规则 + LLM 双层）"""
        if not chapter_content.strip():
            return ClicheResult()

        # 第一层：规则匹配
        rule_cliches = []
        for pattern, cliche_type, suggestion in KNOWN_CLICHES:
            matches = re.findall(pattern, chapter_content)
            for match in matches:
                rule_cliches.append({
                    "phrase": match if isinstance(match, str) else match[0],
                    "type": cliche_type,
                    "suggestion": suggestion,
                })

        # 计算密度
        clean_len = len(chapter_content.replace("\n", "").replace(" ", ""))
        density_ratio = len(rule_cliches) / max(1, clean_len / 1000)
        if density_ratio > 5:
            density = "高"
        elif density_ratio > 2:
            density = "中"
        else:
            density = "低"

        # 第二层：LLM 检测（仅在内容充足时）
        llm_cliches = []
        if clean_len > 500:
            try:
                prompt = f"""请扫描以下小说文本中的陈词滥调（网文俗套、老掉牙比喻、刻板描写）。

【文本】
{chapter_content[:3000]}

以 JSON 格式返回：
{{
  "cliches": [
    {{"phrase": "陈词滥调原文", "type": "类型（比喻/描写/对话/情节）", "suggestion": "改进建议"}}
  ],
  "cliche_density": "低/中/高"
}}"""

                llm_result = await llm_service.structured_json_generate(prompt)
                llm_cliches = llm_result.get("cliches", [])
                density = llm_result.get("cliche_density", density)
            except Exception as e:
                logger.warning(f"LLM cliche scan failed: {e}")

        # 合并去重
        all_cliches = rule_cliches + llm_cliches
        seen = set()
        unique = []
        for c in all_cliches:
            key = c.get("phrase", "")
            if key not in seen:
                seen.add(key)
                unique.append(c)

        return ClicheResult(cliches=unique, cliche_density=density)

    async def diagnose_conflicts(
        self, novel_id: str, chapter_number: int, chapter_content: str
    ) -> ConflictDiagnostic:
        """冲突诊断"""
        if not chapter_content.strip():
            return ConflictDiagnostic()

        prompt = f"""请诊断以下小说章节中的冲突质量。

分析维度：
1. 是否存在真实的冲突（非表面矛盾）
2. 冲突是否有足够的铺垫和升级
3. 解决方案是否合理（非 Deus ex Machina）
4. 冲突是否推动角色成长或情节发展

【文本】
{chapter_content[:4000]}

以 JSON 格式返回：
{{
  "conflicts_found": [
    {{"type": "冲突类型（人际/内心/环境/社会）", "description": "冲突描述", "quality": 0-10, "stakes": "冲突的利害关系"}}
  ],
  "resolution_quality": 0-10,
  "tension_score": 0-100
}}"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            return ConflictDiagnostic(
                conflicts_found=result.get("conflicts_found", []),
                resolution_quality=float(result.get("resolution_quality", 0)),
                tension_score=float(result.get("tension_score", 0)),
            )
        except Exception as e:
            logger.warning(f"LLM conflict diagnosis failed: {e}")
            return ConflictDiagnostic(
                conflicts_found=[],
                resolution_quality=0,
                tension_score=50,
            )

    async def get_improvement_plan(
        self, novel_id: str, chapter_number: int, chapter_content: str
    ) -> ImprovementPlan:
        """生成改进计划"""
        if not chapter_content.strip():
            return ImprovementPlan(overall_assessment="内容为空")

        prompt = f"""请为以下小说章节生成改进计划。

【章节内容】
{chapter_content[:4000]}

以 JSON 格式返回：
{{
  "action_items": [
    {{"priority": "高/中/低", "action": "具体改进项", "reason": "原因", "target": "改进目标"}}
  ],
  "overall_assessment": "总体评价（100字内）"
}}

改进方向：
1. 语言表达优化
2. 情节节奏调整
3. 角色塑造加强
4. 场景描写丰富
5. 情感张力提升"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            return ImprovementPlan(
                action_items=result.get("action_items", []),
                overall_assessment=result.get("overall_assessment", ""),
            )
        except Exception as e:
            logger.warning(f"LLM improvement plan failed: {e}")
            return ImprovementPlan(
                action_items=[{
                    "priority": "中",
                    "action": "使用 LLM 模式获取详细改进建议",
                    "reason": f"LLM 调用失败: {str(e)[:100]}",
                    "target": "全面改进",
                }],
                overall_assessment="自动评估失败，请稍后重试",
            )

    async def run_full_audit(
        self, novel_id: str, chapter_number: int, chapter_content: str
    ) -> Dict[str, Any]:
        """运行全套审计（所有子项并行）"""
        import asyncio

        audit_task = self.run_audit(novel_id, chapter_number, chapter_content)
        anti_ai_task = self.detect_anti_ai(novel_id, chapter_number, chapter_content)
        cliche_task = self.scan_cliches(novel_id, chapter_number, chapter_content)
        conflict_task = self.diagnose_conflicts(novel_id, chapter_number, chapter_content)
        improvement_task = self.get_improvement_plan(novel_id, chapter_number, chapter_content)

        audit, anti_ai, cliche, conflict, improvement = await asyncio.gather(
            audit_task, anti_ai_task, cliche_task, conflict_task, improvement_task,
            return_exceptions=True,
        )

        return {
            "audit": audit.to_dict() if isinstance(audit, AuditResult) else {"error": str(audit)},
            "anti_ai": anti_ai.to_dict() if isinstance(anti_ai, AntiAIResult) else {"error": str(anti_ai)},
            "cliches": cliche.to_dict() if isinstance(cliche, ClicheResult) else {"error": str(cliche)},
            "conflicts": conflict.to_dict() if isinstance(conflict, ConflictDiagnostic) else {"error": str(conflict)},
            "improvement": improvement.to_dict() if isinstance(improvement, ImprovementPlan) else {"error": str(improvement)},
        }


# 单例
audit_service = AuditService()
