"""MacroPlanningDelegate — 宏观章节规划"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class ChapterPlan:
    """单章写作计划"""
    novel_id: str
    chapter_number: int
    phase: str = "development"
    beat_contract: Optional[Dict] = None
    foreshadow_injections: List[Dict] = field(default_factory=list)
    character_focus: Dict[str, Any] = field(default_factory=dict)
    word_budget: int = 3000


class MacroPlanningDelegate:
    """章节级别的宏观规划"""

    async def plan_next_chapter(
        self,
        novel_id: str,
        current_chapter: int,
        story_state: Dict[str, Any] = None,
    ) -> ChapterPlan:
        """规划下一章节"""
        from ..core.story_phase import detect_phase, phase_budget
        from ..pipeline.beat_contracts import BeatContractBuilder

        next_chapter = current_chapter + 1
        phase = detect_phase(next_chapter, story_state.get("total_chapters", 50) if story_state else 50)
        budget = phase_budget(phase)

        # 构建节拍合约
        builder = BeatContractBuilder()
        contract = builder.build(
            novel_id=novel_id,
            chapter_number=next_chapter,
            phase=phase,
            budget=budget,
        )

        plan = ChapterPlan(
            novel_id=novel_id,
            chapter_number=next_chapter,
            phase=phase,
            beat_contract=contract.to_dict(),
            word_budget=budget.get("word_budget", 3000),
            character_focus=story_state.get("character_focus", {}) if story_state else {},
        )

        # 如果有 LLM 服务，尝试用 AI 增强计划
        try:
            plan = await self._ai_enhance_plan(plan, story_state)
        except Exception:
            pass

        return plan

    async def _ai_enhance_plan(self, plan: ChapterPlan, story_state: Dict = None) -> ChapterPlan:
        """使用 LLM 增强计划"""
        from ..services.llm_service import llm_service

        prompt = f"""你是一位小说创作规划专家。请为第{plan.chapter_number}章（阶段：{plan.phase}）提供写作建议。

当前节拍合约：{plan.beat_contract}

请以 JSON 格式返回，包含：
- foreshadow_injections: 应该在此章暗示的伏笔（列表）
- character_focus: 此章应重点描写的角色及其情感弧线
- tension_note: 本章的张力控制建议"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            if isinstance(result, dict):
                if "foreshadow_injections" in result:
                    plan.foreshadow_injections = result["foreshadow_injections"]
                if "character_focus" in result:
                    plan.character_focus.update(result["character_focus"])
        except Exception:
            pass

        return plan

    async def adjust_plan(
        self,
        novel_id: str,
        chapter_number: int,
        feedback: str,
    ) -> ChapterPlan:
        """根据反馈调整计划"""
        return await self.plan_next_chapter(
            novel_id=novel_id,
            current_chapter=chapter_number,
            story_state={"feedback": feedback},
        )
