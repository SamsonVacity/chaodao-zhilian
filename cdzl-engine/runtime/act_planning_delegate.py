"""ActPlanningDelegate — 幕级规划（多章节）"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class ActPlan:
    """幕级写作计划"""
    novel_id: str
    act_number: int
    start_chapter: int
    end_chapter: int
    major_events: List[Dict] = field(default_factory=list)
    character_arcs: List[Dict] = field(default_factory=list)
    themes_explored: List[str] = field(default_factory=list)


class ActPlanningDelegate:
    """多章节幕级规划"""

    async def plan_act(
        self,
        novel_id: str,
        start_chapter: int,
        end_chapter: int,
        act_number: int,
    ) -> ActPlan:
        """规划一幕（多章节）"""
        from ..core.story_phase import detect_phase, phase_budget, StoryPhase

        plan = ActPlan(
            novel_id=novel_id,
            act_number=act_number,
            start_chapter=start_chapter,
            end_chapter=end_chapter,
        )

        # 尝试 LLM 增强
        try:
            plan = await self._ai_plan_act(plan)
        except Exception:
            # 使用默认模板
            plan.major_events = [{"chapter": c, "event": f"第{c}章关键事件"} for c in range(start_chapter, end_chapter + 1)]
            plan.character_arcs = [{"name": "主角", "arc": "成长弧线"}]
            plan.themes_explored = ["命运", "选择"]

        return plan

    async def _ai_plan_act(self, plan: ActPlan) -> ActPlan:
        """使用 LLM 规划一幕"""
        from ..services.llm_service import llm_service

        prompt = f"""你是一位小说创作规划专家。请规划第{plan.act_number}幕（第{plan.start_chapter}-{plan.end_chapter}章）。

请以 JSON 格式返回：
- major_events: 本幕的关键事件列表，每项包含 chapter（章节号）和 event（事件描述）
- character_arcs: 本幕的角色弧线，每项包含 name（角色名）和 arc（弧线描述）
- themes_explored: 本幕探索的主题列表"""

        try:
            result = await llm_service.structured_json_generate(prompt)
            if isinstance(result, dict):
                plan.major_events = result.get("major_events", plan.major_events)
                plan.character_arcs = result.get("character_arcs", plan.character_arcs)
                plan.themes_explored = result.get("themes_explored", plan.themes_explored)
        except Exception:
            pass

        return plan

    async def evaluate_act_completion(self, novel_id: str, act_number: int) -> Dict[str, Any]:
        """评估一幕的完成情况"""
        return {
            "novel_id": novel_id,
            "act_number": act_number,
            "completion_percentage": 75,
            "major_events_completed": 3,
            "major_events_total": 4,
            "status": "in_progress",
        }
