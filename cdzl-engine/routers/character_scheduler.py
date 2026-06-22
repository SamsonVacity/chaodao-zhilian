"""
角色智能调度 API
- POST /api/v1/engine/character-scheduler/schedule — 智能角色调度
"""
import logging
from typing import List

from fastapi import APIRouter, HTTPException

from models.schemas import (
    CharacterInput, ScheduleRequest, CharacterOutput, ScheduleResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/character-scheduler", tags=["Character-Scheduler"])


@router.get("/health")
async def health():
    return {"status": "ok", "service": "character-scheduler"}


# 重要性优先级映射
IMPORTANCE_PRIORITY = {
    "protagonist": 0,
    "major": 1,
    "minor": 2,
    "background": 3
}


def _schedule_characters(
    outline: str,
    characters: List[CharacterInput],
    max_characters: int,
    mentioned_names: List[str]
) -> tuple:
    """智能角色调度算法

    策略：
    1. 大纲提及的角色 → 最高优先级
    2. 未提及的角色 → 重要性 > 活动度
    3. 最大限制截断
    """
    mentioned_chars = []
    unmentioned_chars = []
    for char in characters:
        is_mentioned = char.name in mentioned_names or char.name in outline
        is_recent = char.activity_count <= 1
        priority = IMPORTANCE_PRIORITY.get(char.importance.lower(), 3)
        if is_mentioned:
            mentioned_chars.append((char, is_recent, priority))
        else:
            unmentioned_chars.append((char, is_recent, priority))

    unmentioned_chars.sort(key=lambda x: (x[2], -x[0].activity_count))
    queue = mentioned_chars + unmentioned_chars
    selected = queue[:max_characters]
    rejected = queue[max_characters:]
    return selected, rejected


def _generate_context(selected: List[tuple]) -> str:
    """生成角色上下文 Prompt"""
    lines = ["【角色设定约束】\n"]
    for char, is_recent, _ in selected:
        lines.append(f"角色：{char.name}\n")
        lines.append(f"重要性：{char.importance}\n")
        lines.append(f"心理状态：{char.mental_state}\n")
        if char.mental_state_reason:
            lines.append(f"心理原因：{char.mental_state_reason}\n")
        if char.verbal_tic:
            lines.append(f"口头禅：{char.verbal_tic}\n")
        if char.idle_behavior:
            lines.append(f"待机动作：{char.idle_behavior}\n")
        if is_recent:
            lines.append(f"[连续性约束] {char.name} 刚在上一章出场，需保持人设一致性。\n")
        lines.append("\n")
    return "".join(lines)


@router.post("/schedule", response_model=ScheduleResponse)
async def schedule_characters(request: ScheduleRequest):
    """智能角色调度

    根据章节大纲和角色信息，智能选择合适的角色用于上下文构建。
    """
    try:
        logger.info(
            f"角色调度请求: 大纲长度={len(request.outline)}, "
            f"角色数={len(request.characters)}, 最大={request.max_characters}"
        )

        selected, rejected = _schedule_characters(
            outline=request.outline,
            characters=request.characters,
            max_characters=request.max_characters,
            mentioned_names=request.mentioned_names
        )

        context = _generate_context(selected)

        selected_outputs = []
        for char, is_recent, _ in selected:
            selected_outputs.append(CharacterOutput(
                id=char.id, name=char.name, importance=char.importance,
                activity_count=char.activity_count, mental_state=char.mental_state,
                verbal_tic=char.verbal_tic, idle_behavior=char.idle_behavior,
                is_mentioned=char.name in request.mentioned_names or char.name in request.outline,
                is_selected=True, is_recently_appeared=is_recent
            ))

        rejected_outputs = []
        for char, is_recent, _ in rejected:
            rejected_outputs.append(CharacterOutput(
                id=char.id, name=char.name, importance=char.importance,
                activity_count=char.activity_count, mental_state=char.mental_state,
                verbal_tic=char.verbal_tic, idle_behavior=char.idle_behavior,
                is_mentioned=char.name in request.mentioned_names or char.name in request.outline,
                is_selected=False, is_recently_appeared=is_recent,
                reject_reason=f"超出最大角色数限制({request.max_characters})"
            ))

        estimated_tokens = len(context) // 4
        scheduling_log = [
            f"输入角色: {len(request.characters)}",
            f"大纲提及: {len(request.mentioned_names)}",
            f"选中角色: {len(selected)}",
            f"拒绝角色: {len(rejected)}",
            f"估算Token: {estimated_tokens}"
        ]

        logger.info(f"角色调度完成: 选中{len(selected)}个, 拒绝{len(rejected)}个")

        return ScheduleResponse(
            selected_characters=selected_outputs,
            rejected_characters=rejected_outputs,
            generated_context=context,
            total_tokens=estimated_tokens,
            scheduling_log=scheduling_log
        )

    except Exception as e:
        logger.error(f"角色调度失败: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
