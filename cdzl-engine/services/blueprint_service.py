"""
Blueprint Service — 蓝图规划服务

从 blueprint_router 提取的独立服务层，支持：
- 幕级规划（Plan Act）
- 章节蓝图（Plan Chapter）
- 规划符合度评估（Evaluate）
- 多结构类型支持
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional

from services.llm_service import llm_service

logger = logging.getLogger(__name__)


# ============================================================================
# 数据类
# ============================================================================

@dataclass
class ActPlan:
    """幕级规划"""
    act_number: int
    major_events: List[Dict] = field(default_factory=list)
    character_arcs: List[Dict] = field(default_factory=list)
    themes: List[str] = field(default_factory=list)
    structure_type: str = "THREE_ACT"
    word_budget: int = 30000

    def to_dict(self) -> Dict:
        return {
            "act_number": self.act_number,
            "major_events": self.major_events,
            "character_arcs": self.character_arcs,
            "themes": self.themes,
            "structure_type": self.structure_type,
            "word_budget": self.word_budget,
        }


@dataclass
class ChapterBlueprint:
    """章节蓝图"""
    chapter_number: int
    phase: str = "development"
    beat_contract: Optional[Dict] = None
    foreshadow_injections: List[Dict] = field(default_factory=list)
    character_focus: Dict[str, str] = field(default_factory=dict)
    word_budget: int = 3000
    themes_to_advance: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return {
            "chapter_number": self.chapter_number,
            "phase": self.phase,
            "beat_contract": self.beat_contract,
            "foreshadow_injections": self.foreshadow_injections,
            "character_focus": self.character_focus,
            "word_budget": self.word_budget,
            "themes_to_advance": self.themes_to_advance,
        }


@dataclass
class PlanEvaluation:
    """规划符合度评估"""
    compliance_score: float = 0.0
    issues: List[str] = field(default_factory=list)
    suggestions: List[str] = field(default_factory=list)
    exceeded_items: List[str] = field(default_factory=list)
    missing_items: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return {
            "compliance_score": self.compliance_score,
            "issues": self.issues,
            "suggestions": self.suggestions,
            "exceeded_items": self.exceeded_items,
            "missing_items": self.missing_items,
        }


# ============================================================================
# 结构类型配置
# ============================================================================

STRUCTURE_CONFIGS = {
    "THREE_ACT": {
        "name": "三幕结构",
        "acts": 3,
        "description": "第一幕（建置）→ 第二幕（对抗）→ 第三幕（解决）",
        "act_prompts": {
            1: "建置阶段：引入主角、世界观、核心冲突的种子",
            2: "对抗阶段：冲突升级、角色成长、伏笔展开、剧情转折",
            3: "解决阶段：高潮对决、角色弧线完成、伏笔回收",
        },
    },
    "FOUR_ACT": {
        "name": "四幕结构",
        "acts": 4,
        "description": "建置 → 复杂化 → 危机 → 高潮/解决",
        "act_prompts": {
            1: "建置：引入角色和世界观",
            2: "复杂化：冲突升级，新势力介入",
            3: "危机：角色面临最大考验",
            4: "高潮：最终对决与解决",
        },
    },
    "HERO_JOURNEY": {
        "name": "英雄之旅",
        "acts": 3,
        "description": "平凡世界 → 冒险召唤 → 考验 → 回归",
        "act_prompts": {
            1: "启程：平凡世界、冒险召唤、拒绝召唤、导师出现",
            2: "启蒙：考验、接近核心、磨难、奖励",
            3: "回归：返回之路、复活、携万能药回归",
        },
    },
    "FREYTAG": {
        "name": "五段式",
        "acts": 5,
        "description": "开端 → 上升 → 高潮 → 下降 → 结局",
        "act_prompts": {
            1: "开端：介绍背景和角色",
            2: "上升：冲突逐步升级",
            3: "高潮：故事转折点",
            4: "下降：后果展开",
            5: "结局：收束与反思",
        },
    },
}

PHASE_DESCRIPTIONS = {
    "opening": "开篇阶段：建立世界观，引入主角，埋设核心伏笔",
    "development": "发展阶段：深化冲突，角色成长，多线并行推进",
    "convergence": "收束阶段：多条故事线交汇，真相浮出水面",
    "finale": "终局阶段：高潮对决，角色弧线完成，伏笔回收",
}


# ============================================================================
# BlueprintService
# ============================================================================

class BlueprintService:
    """蓝图规划服务"""

    async def plan_act(
        self,
        novel_id: str,
        act_number: int = 1,
        start_chapter: int = 1,
        end_chapter: int = 10,
        structure_type: str = "THREE_ACT",
        existing_events: Optional[List[Dict]] = None,
        novel_premise: str = "",
        genre: str = "",
    ) -> ActPlan:
        """LLM 规划一幕"""
        structure = STRUCTURE_CONFIGS.get(structure_type, STRUCTURE_CONFIGS["THREE_ACT"])
        act_guidance = structure["act_prompts"].get(act_number, "")

        existing_text = ""
        if existing_events:
            existing_text = "\n".join(
                f"- 第{e.get('chapter', '?')}章: {e.get('event', '')}"
                for e in existing_events
            )

        prompt = f"""你是一位小说结构规划师。请为一部小说规划第{act_number}幕（第{start_chapter}章至第{end_chapter}章）。

【结构类型】{structure['name']}
【幕级指导】{act_guidance}
【小说前提】{novel_premise or '未设定'}
【类型】{genre or '未指定'}
【已有事件】
{existing_text or '暂无'}

请以 JSON 格式返回：
{{
  "major_events": [
    {{"chapter": 章节号, "event": "事件描述（20-50字）", "significance": "重要性（关键/重要/一般）", "type": "事件类型"}}
  ],
  "character_arcs": [
    {{"name": "角色名", "arc": "本幕弧线描述", "key_chapter": 关键章节, "change": "角色在本幕的变化"}}
  ],
  "themes": ["核心主题1", "核心主题2"]
}}

要求：
1. 每章至少1个主要事件
2. 事件之间要有因果链
3. 角色弧线要有起伏变化"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            return ActPlan(
                act_number=act_number,
                major_events=result.get("major_events", []),
                character_arcs=result.get("character_arcs", []),
                themes=result.get("themes", []),
                structure_type=structure_type,
                word_budget=(end_chapter - start_chapter + 1) * 3000,
            )
        except Exception as e:
            logger.warning(f"LLM plan_act failed: {e}")
            # 规则降级：生成基本框架
            return self._plan_act_rule(act_number, start_chapter, end_chapter, structure_type)

    def _plan_act_rule(
        self,
        act_number: int,
        start_chapter: int,
        end_chapter: int,
        structure_type: str,
    ) -> ActPlan:
        """规则降级：生成基本幕级框架"""
        events = []
        for ch in range(start_chapter, end_chapter + 1):
            events.append({
                "chapter": ch,
                "event": f"第{ch}章核心事件（自动生成）",
                "significance": "一般",
                "type": "自动规划",
            })
        return ActPlan(
            act_number=act_number,
            major_events=events,
            themes=["自动生成的主题"],
            structure_type=structure_type,
        )

    async def plan_chapter(
        self,
        novel_id: str,
        chapter_number: int = 1,
        phase: str = "development",
        total_chapters: int = 50,
        character_focus: Optional[Dict[str, Any]] = None,
        foreshadows: Optional[List[Dict]] = None,
        accumulated_outline: str = "",
    ) -> ChapterBlueprint:
        """LLM 规划单章蓝图"""
        phase_guidance = PHASE_DESCRIPTIONS.get(phase, PHASE_DESCRIPTIONS["development"])

        character_text = ""
        if character_focus:
            character_text = "\n".join(
                f"- {name}: {info}" for name, info in character_focus.items()
            )

        foreshadow_text = ""
        if foreshadows:
            foreshadow_text = "\n".join(
                f"- [{f.get('severity', '普通')}] {f.get('title', '')}: {f.get('description', '')[:100]}"
                for f in foreshadows[:5]
            )

        prompt = f"""你是一位小说章节规划师。请为一部小说规划第{chapter_number}章（共{total_chapters}章）。

【当前阶段】{phase}
【阶段指导】{phase_guidance}
【累积大纲】{accumulated_outline[:500] or '未设定'}

【角色关注】
{character_text or '默认主角'}

【待推进伏笔】
{foreshadow_text or '无特定伏笔'}

请以 JSON 格式返回：
{{
  "chapter_number": {chapter_number},
  "phase": "{phase}",
  "beat_contract": {{
    "beats": [
      {{"type": "节拍类型（opening_hook/conflict_escalation/revelation/character_moment/cliffhanger/resolution/transition/atmosphere）", "description": "节拍描述（20-50字）", "word_budget": 字数}}
    ]
  }},
  "foreshadow_injections": [
    {{"id": "伏笔ID", "hint_text": "暗示文本（如何在本章埋设）", "position": "位置（开头/中间/结尾）"}}
  ],
  "character_focus": {{
    "主角": "本章角色弧线进展描述"
  }},
  "word_budget": 3000,
  "themes_to_advance": ["需推进的主题"]
}}

要求：
1. 节拍数 3-6 个
2. 字数预算合理分配
3. 至少推进1个伏笔或埋设新伏笔"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            return ChapterBlueprint(
                chapter_number=chapter_number,
                phase=phase,
                beat_contract=result.get("beat_contract"),
                foreshadow_injections=result.get("foreshadow_injections", []),
                character_focus=result.get("character_focus", {}),
                word_budget=result.get("word_budget", 3000),
                themes_to_advance=result.get("themes_to_advance", []),
            )
        except Exception as e:
            logger.warning(f"LLM plan_chapter failed: {e}")
            return self._plan_chapter_rule(chapter_number, phase)

    def _plan_chapter_rule(self, chapter_number: int, phase: str) -> ChapterBlueprint:
        """规则降级：生成基本章节蓝图"""
        phase_beats = {
            "opening": [
                {"type": "atmosphere", "description": "建立场景氛围", "word_budget": 500},
                {"type": "opening_hook", "description": "引出核心矛盾", "word_budget": 600},
                {"type": "character_moment", "description": "展示主角性格", "word_budget": 800},
                {"type": "conflict_escalation", "description": "首次冲突", "word_budget": 700},
                {"type": "transition", "description": "铺设线索", "word_budget": 400},
            ],
            "development": [
                {"type": "opening_hook", "description": "承接上章", "word_budget": 400},
                {"type": "conflict_escalation", "description": "深化冲突", "word_budget": 800},
                {"type": "character_moment", "description": "角色成长", "word_budget": 600},
                {"type": "revelation", "description": "揭示信息", "word_budget": 500},
                {"type": "transition", "description": "埋设伏线", "word_budget": 400},
                {"type": "cliffhanger", "description": "悬念收尾", "word_budget": 300},
            ],
            "convergence": [
                {"type": "conflict_escalation", "description": "多线交汇", "word_budget": 1000},
                {"type": "revelation", "description": "真相浮现", "word_budget": 800},
                {"type": "character_moment", "description": "关键抉择", "word_budget": 700},
                {"type": "cliffhanger", "description": "终局悬念", "word_budget": 500},
            ],
            "finale": [
                {"type": "conflict_escalation", "description": "最终对决", "word_budget": 1200},
                {"type": "resolution", "description": "矛盾解决", "word_budget": 800},
                {"type": "character_moment", "description": "弧线完成", "word_budget": 600},
                {"type": "atmosphere", "description": "余韵反思", "word_budget": 400},
            ],
        }
        beats = phase_beats.get(phase, phase_beats["development"])
        return ChapterBlueprint(
            chapter_number=chapter_number,
            phase=phase,
            beat_contract={"beats": beats},
            word_budget=3000,
        )

    async def evaluate_plan(
        self,
        novel_id: str,
        chapter_number: int,
        chapter_content: str,
        plan_content: Optional[Dict[str, Any]] = None,
    ) -> PlanEvaluation:
        """LLM 评估章节是否符合规划"""
        if not chapter_content.strip():
            return PlanEvaluation(
                compliance_score=0,
                issues=["章节内容为空"],
            )

        plan_text = ""
        if plan_content:
            import json
            plan_text = json.dumps(plan_content, ensure_ascii=False, indent=2)[:2000]

        prompt = f"""请评估以下章节内容与规划的符合度。

【章节内容】
{chapter_content[:4000]}

【规划】
{plan_text or '无特定规划'}

请以 JSON 格式返回：
{{
  "compliance_score": 0-100,
  "issues": ["符合度问题1", "问题2"],
  "suggestions": ["改进建议1", "建议2"],
  "exceeded_items": ["超出规划的部分"],
  "missing_items": ["遗漏的规划要点"]
}}

评估维度：
1. 事件完成度（规划中的事件是否实现）
2. 角色弧线符合度
3. 主题一致性
4. 伏笔推进情况"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            return PlanEvaluation(
                compliance_score=float(result.get("compliance_score", 0)),
                issues=result.get("issues", []),
                suggestions=result.get("suggestions", []),
                exceeded_items=result.get("exceeded_items", []),
                missing_items=result.get("missing_items", []),
            )
        except Exception as e:
            logger.warning(f"LLM evaluate_plan failed: {e}")
            # 规则降级：基于字数的简单评估
            return self._evaluate_rule(chapter_content, plan_content)

    def _evaluate_rule(
        self,
        chapter_content: str,
        plan_content: Optional[Dict] = None,
    ) -> PlanEvaluation:
        """规则降级：简单评估"""
        word_count = len(chapter_content.replace("\n", "").replace(" ", ""))
        score = 80.0
        issues = []
        suggestions = []

        if word_count < 1000:
            score -= 30
            issues.append("章节字数过少（<1000字）")
            suggestions.append("建议扩充内容至3000字以上")
        elif word_count < 2000:
            score -= 15
            issues.append("章节字数偏少（<2000字）")
            suggestions.append("建议补充场景描写或对话")
        elif word_count > 8000:
            score -= 10
            issues.append("章节字数偏多（>8000字）")
            suggestions.append("建议拆分或精简")

        return PlanEvaluation(
            compliance_score=max(0, score),
            issues=issues,
            suggestions=suggestions,
        )

    async def generate_full_outline(
        self,
        novel_id: str,
        total_chapters: int = 50,
        structure_type: str = "THREE_ACT",
        novel_premise: str = "",
        genre: str = "",
    ) -> List[ActPlan]:
        """生成完整大纲（多幕）"""
        structure = STRUCTURE_CONFIGS.get(structure_type, STRUCTURE_CONFIGS["THREE_ACT"])
        total_acts = structure["acts"]
        chapters_per_act = max(1, total_chapters // total_acts)

        acts = []
        for act_num in range(1, total_acts + 1):
            start = (act_num - 1) * chapters_per_act + 1
            end = act_num * chapters_per_act if act_num < total_acts else total_chapters

            plan = await self.plan_act(
                novel_id=novel_id,
                act_number=act_num,
                start_chapter=start,
                end_chapter=end,
                structure_type=structure_type,
                novel_premise=novel_premise,
                genre=genre,
            )
            acts.append(plan)

        return acts


# 单例
blueprint_service = BlueprintService()
