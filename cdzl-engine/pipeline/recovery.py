"""流水线恢复机制——步骤失败时自动回滚到检查点"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum
from typing import Any, Optional


class RecoveryActionType(str, Enum):
    RETRY = "retry"
    ROLLBACK_AND_RETRY = "rollback_and_retry"
    ABORT = "abort"
    SKIP = "skip"


@dataclass
class RecoveryAction:
    """恢复操作"""
    action_type: RecoveryActionType
    message: str = ""
    rollback_to: Optional[int] = None  # 回滚到的检查点章节号


class PipelineRecovery:
    """流水线错误恢复器"""

    def __init__(self, max_retries: int = 2):
        self.max_retries = max_retries
        self._retry_counts: dict = {}

    def recover(
        self,
        step_name: str,
        error: str,
        context: Any,
    ) -> Optional[RecoveryAction]:
        """分析错误并决定恢复操作"""
        error_key = f"{getattr(context, 'novel_id', 'unknown')}:{step_name}"
        retry_count = self._retry_counts.get(error_key, 0)
        self._retry_counts[error_key] = retry_count + 1

        # 超过最大重试次数，中止
        if retry_count >= self.max_retries:
            return RecoveryAction(
                action_type=RecoveryActionType.ABORT,
                message=f"步骤 [{step_name}] 已失败 {retry_count + 1} 次，中止流水线：{error}",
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
