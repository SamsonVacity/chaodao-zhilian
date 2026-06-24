"""流水线恢复机制——步骤失败时自动回滚到检查点 + 波次遥测

对标 PlotPilot 的 PipelineRecoveryService:
- StepCommitBoundary（步骤提交边界）
- 中断策略（RETRY_STEP / PRESERVE_RESULT / PAUSE_REVIEW）
- 波次元数据（wave index/id/label）
- 波次进度追踪 + 事件记录
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional


class RecoveryActionType(str, Enum):
    RETRY = "retry"
    ROLLBACK_AND_RETRY = "rollback_and_retry"
    ABORT = "abort"
    SKIP = "skip"


class StepCommitKind(str, Enum):
    TRANSIENT = "transient"  # 失败后必须重做
    STABLE = "stable"        # 失败后可保留已提交结果


class InterruptedAction(str, Enum):
    RETRY_STEP = "retry_step"
    PRESERVE_RESULT = "preserve_result"
    PAUSE_REVIEW = "pause_review"


@dataclass
class RecoveryAction:
    """恢复操作"""
    action_type: RecoveryActionType
    message: str = ""
    rollback_to: Optional[int] = None  # 回滚到的检查点章节号


@dataclass
class StepBoundary:
    """步骤提交边界"""
    step_name: str
    commit_kind: StepCommitKind
    on_interrupted: InterruptedAction = InterruptedAction.RETRY_STEP


@dataclass
class WaveMeta:
    """波次元数据"""
    index: int
    id: str
    label: str


@dataclass
class WaveEvent:
    """波次事件"""
    timestamp: float
    wave: int
    wave_id: str
    substep: str
    label: str


# 对标 PlotPilot 的 PIPELINE_STEP_BOUNDARIES
PIPELINE_STEP_BOUNDARIES: Dict[str, StepBoundary] = {
    "load_state":           StepBoundary("load_state",           StepCommitKind.TRANSIENT),
    "compile_context":      StepBoundary("compile_context",      StepCommitKind.TRANSIENT),
    "build_beat_contract":  StepBoundary("build_beat_contract",  StepCommitKind.STABLE),
    "generate_prompt":      StepBoundary("generate_prompt",      StepCommitKind.TRANSIENT),
    "invoke_llm":           StepBoundary("invoke_llm",           StepCommitKind.TRANSIENT),
    "prose_compose":        StepBoundary("prose_compose",        StepCommitKind.STABLE,
                                        InterruptedAction.PRESERVE_RESULT),
    "apply_foreshadows":    StepBoundary("apply_foreshadows",    StepCommitKind.STABLE),
    "quality_guardrails":   StepBoundary("quality_guardrails",   StepCommitKind.STABLE,
                                        InterruptedAction.PRESERVE_RESULT),
    "save_checkpoint":      StepBoundary("save_checkpoint",      StepCommitKind.STABLE,
                                        InterruptedAction.PRESERVE_RESULT),
    "update_evolution":     StepBoundary("update_evolution",     StepCommitKind.STABLE,
                                        InterruptedAction.PRESERVE_RESULT),
}

# 对标 PlotPilot 的 STORY_PIPELINE_WAVES
STORY_PIPELINE_WAVES: List[WaveMeta] = [
    WaveMeta(index=1,  id="load_state",          label="加载状态"),
    WaveMeta(index=2,  id="compile_context",     label="组装上下文"),
    WaveMeta(index=3,  id="build_beat_contract", label="节拍合约"),
    WaveMeta(index=4,  id="generate_prompt",     label="构建提示词"),
    WaveMeta(index=5,  id="invoke_llm",          label="正文生成"),
    WaveMeta(index=6,  id="prose_compose",       label="散文润色"),
    WaveMeta(index=7,  id="apply_foreshadows",   label="伏笔注入"),
    WaveMeta(index=8,  id="quality_guardrails",  label="质量护栏"),
    WaveMeta(index=9,  id="save_checkpoint",     label="保存检查点"),
    WaveMeta(index=10, id="update_evolution",    label="演进更新"),
]

WAVE_TOTAL = len(STORY_PIPELINE_WAVES)

# 步骤名 → 波次索引映射
STEP_TO_WAVE: Dict[str, int] = {w.id: w.index for w in STORY_PIPELINE_WAVES}


class PipelineRecovery:
    """流水线错误恢复器 + 波次遥测"""

    def __init__(self, max_retries: int = 2):
        self.max_retries = max_retries
        self._retry_counts: dict = {}
        # 波次遥测状态（按 novel_id:chapter_number 索引）
        self._wave_states: Dict[str, Dict[str, Any]] = {}

    # ========================================================================
    # 步骤边界查询
    # ========================================================================

    @staticmethod
    def get_boundary(step_name: str) -> StepBoundary:
        """获取步骤提交边界"""
        return PIPELINE_STEP_BOUNDARIES.get(
            step_name,
            StepBoundary(step_name, StepCommitKind.TRANSIENT),
        )

    @staticmethod
    def is_stable_commit(step_name: str) -> bool:
        """是否为稳定提交步骤"""
        return PipelineRecovery.get_boundary(step_name).commit_kind == StepCommitKind.STABLE

    @staticmethod
    def get_recovery_action(step_name: str) -> InterruptedAction:
        """获取中断后的恢复策略"""
        return PipelineRecovery.get_boundary(step_name).on_interrupted

    # ========================================================================
    # 波次元数据
    # ========================================================================

    @staticmethod
    def get_wave_meta(wave_index: int) -> Optional[WaveMeta]:
        """获取波次元数据"""
        if 1 <= wave_index <= WAVE_TOTAL:
            return STORY_PIPELINE_WAVES[wave_index - 1]
        return None

    @staticmethod
    def get_waves_manifest() -> List[WaveMeta]:
        """获取全部波次清单"""
        return list(STORY_PIPELINE_WAVES)

    @staticmethod
    def get_wave_total() -> int:
        """获取波次总数"""
        return WAVE_TOTAL

    @staticmethod
    def step_to_wave_index(step_name: str) -> int:
        """步骤名 → 波次索引"""
        return STEP_TO_WAVE.get(step_name, 0)

    # ========================================================================
    # 波次遥测状态管理
    # ========================================================================

    def _state_key(self, novel_id: str, chapter_number: int) -> str:
        return f"{novel_id}:{chapter_number}"

    def init_wave_state(self, novel_id: str, chapter_number: int):
        """初始化波次遥测状态"""
        key = self._state_key(novel_id, chapter_number)
        self._wave_states[key] = {
            "novel_id": novel_id,
            "chapter_number": chapter_number,
            "current_step": "",
            "stable_checkpoint": None,
            "errors": [],
            "wave_events": [],
            "wave_started_at": {},
        }

    def record_step_started(self, novel_id: str, chapter_number: int, step_name: str):
        """记录步骤开始"""
        key = self._state_key(novel_id, chapter_number)
        state = self._wave_states.get(key)
        if not state:
            return

        state["current_step"] = step_name
        wave_idx = self.step_to_wave_index(step_name)

        if wave_idx > 0:
            wave = self.get_wave_meta(wave_idx)
            if wave and wave_idx not in state["wave_started_at"]:
                state["wave_started_at"][wave_idx] = time.time()

            state["wave_events"].append({
                "timestamp": time.time(),
                "wave": wave_idx,
                "wave_id": wave.id if wave else step_name,
                "substep": step_name,
                "label": wave.label if wave else step_name,
            })

        # 稳定提交步骤 → 更新 checkpoint
        if self.is_stable_commit(step_name):
            state["stable_checkpoint"] = step_name

    def record_step_error(self, novel_id: str, chapter_number: int, step_name: str, error: str):
        """记录步骤错误"""
        key = self._state_key(novel_id, chapter_number)
        state = self._wave_states.get(key)
        if not state:
            return
        state["errors"].append({
            "step": step_name,
            "message": error,
            "timestamp": time.time(),
        })

    def get_wave_progress(self, novel_id: str, chapter_number: int) -> Dict[str, Any]:
        """获取波次进度"""
        key = self._state_key(novel_id, chapter_number)
        state = self._wave_states.get(key)
        if not state:
            return {"wave_index": 0, "wave_id": "idle", "total": WAVE_TOTAL}

        current_idx = self.step_to_wave_index(state.get("current_step", ""))
        wave = self.get_wave_meta(current_idx) if current_idx > 0 else None
        started_at = state["wave_started_at"].get(current_idx) if current_idx > 0 else None

        return {
            "wave_index": current_idx,
            "wave_id": wave.id if wave else "idle",
            "wave_label": wave.label if wave else "等待中",
            "total": WAVE_TOTAL,
            "started_at": started_at,
            "duration_ms": (time.time() - started_at) * 1000 if started_at else None,
            "completed_steps": current_idx - 1 if current_idx > 0 else 0,
            "errors": len(state["errors"]),
            "events": state["wave_events"][-10:],  # 最近 10 个事件
        }

    def clear_wave_state(self, novel_id: str, chapter_number: int):
        """清除波次遥测状态"""
        key = self._state_key(novel_id, chapter_number)
        self._wave_states.pop(key, None)

    # ========================================================================
    # 错误恢复
    # ========================================================================

    def recover(
        self,
        step_name: str,
        error: str,
        context: Any,
    ) -> Optional[RecoveryAction]:
        """分析错误并决定恢复操作"""
        novel_id = getattr(context, 'novel_id', 'unknown')
        error_key = f"{novel_id}:{step_name}"
        retry_count = self._retry_counts.get(error_key, 0)
        self._retry_counts[error_key] = retry_count + 1

        # 超过最大重试次数，中止
        if retry_count >= self.max_retries:
            return RecoveryAction(
                action_type=RecoveryActionType.ABORT,
                message=f"步骤 [{step_name}] 已失败 {retry_count + 1} 次，中止流水线：{error}",
            )

        # 检查步骤边界策略
        boundary = self.get_boundary(step_name)
        if boundary.on_interrupted == InterruptedAction.PRESERVE_RESULT:
            return RecoveryAction(
                action_type=RecoveryActionType.SKIP,
                message=f"步骤 [{step_name}] 为 STABLE 步骤，保留已有结果继续执行：{error[:100]}",
            )
        elif boundary.on_interrupted == InterruptedAction.PAUSE_REVIEW:
            return RecoveryAction(
                action_type=RecoveryActionType.ABORT,
                message=f"步骤 [{step_name}] 需要人工审阅：{error[:200]}",
            )

        # LLM 相关错误：直接重试
        llm_errors = ["timeout", "rate_limit", "connection", "500", "502", "503", "504"]
        if any(e in error.lower() for e in llm_errors):
            return RecoveryAction(
                action_type=RecoveryActionType.RETRY,
                message=f"LLM 调用异常，准备重试 [{step_name}] (第 {retry_count + 1} 次重试)",
            )

        # 上下文/状态错误：回滚
        context_errors = ["context", "state", "not_found", "key_error", "missing"]
        if any(e in error.lower() for e in context_errors):
            chapter = getattr(context, 'chapter_number', None)
            return RecoveryAction(
                action_type=RecoveryActionType.ROLLBACK_AND_RETRY,
                rollback_to=chapter - 1 if chapter else None,
                message=f"上下文状态异常，回滚到检查点后重试 [{step_name}]",
            )

        # 默认：重试一次
        return RecoveryAction(
            action_type=RecoveryActionType.RETRY,
            message=f"步骤 [{step_name}] 异常，重试 (第 {retry_count + 1} 次): {error[:200]}",
        )

    def reset(self, novel_id: str = None):
        """重置重试计数"""
        if novel_id:
            keys = [k for k in self._retry_counts if k.startswith(novel_id)]
            for k in keys:
                del self._retry_counts[k]
        else:
            self._retry_counts.clear()
