"""流水线遥测——记录每步耗时、Token 用量和护栏评分"""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Dict, List


@dataclass
class StepTiming:
    """单步耗时记录"""
    step_name: str
    duration_ms: float
    tokens_used: int = 0
    success: bool = True


@dataclass
class PipelineTelemetry:
    """完整流水线遥测数据"""

    novel_id: str = ""
    chapter_number: int = 0
    step_timings: List[StepTiming] = field(default_factory=list)
    total_tokens: int = 0
    guardrail_scores: Dict[str, float] = field(default_factory=dict)
    start_time: float = 0.0
    end_time: float = 0.0

    def __post_init__(self):
        self.start_time = time.time()

    def record_step(self, step_name: str, duration_ms: float, tokens_used: int = 0, success: bool = True):
        """记录一个步骤的执行数据"""
        self.step_timings.append(StepTiming(
            step_name=step_name,
            duration_ms=duration_ms,
            tokens_used=tokens_used,
            success=success,
        ))
        self.total_tokens += tokens_used

    def record_guardrail_score(self, name: str, score: float):
        """记录护栏评分"""
        self.guardrail_scores[name] = score

    def finalize(self):
        """完成遥测记录"""
        self.end_time = time.time()

    def get_run_report(self) -> str:
        """生成人类可读的执行报告"""
        total_duration = (self.end_time - self.start_time) * 1000 if self.end_time else 0
        lines = [
            f"=== 流水线执行报告 ===",
            f"小说 ID: {self.novel_id}",
            f"章节: {self.chapter_number}",
            f"总耗时: {total_duration:.0f}ms",
            f"Token 用量: {self.total_tokens}",
            f"",
            f"--- 步骤详情 ---",
        ]

        for timing in self.step_timings:
            status = "✅" if timing.success else "❌"
            lines.append(f"  {status} {timing.step_name}: {timing.duration_ms:.0f}ms (tokens: {timing.tokens_used})")

        if self.guardrail_scores:
            lines.append(f"")
            lines.append(f"--- 护栏评分 ---")
            for name, score in self.guardrail_scores.items():
                lines.append(f"  {name}: {score:.1f}/100")

        lines.append(f"=========================")
        return "\n".join(lines)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "novel_id": self.novel_id,
            "chapter_number": self.chapter_number,
            "step_count": len(self.step_timings),
            "total_duration_ms": (self.end_time - self.start_time) * 1000 if self.end_time else 0,
            "total_tokens": self.total_tokens,
            "steps": [
                {"name": s.step_name, "duration_ms": s.duration_ms, "tokens": s.tokens_used, "success": s.success}
                for s in self.step_timings
            ],
            "guardrail_scores": self.guardrail_scores,
            "failed_steps": sum(1 for s in self.step_timings if not s.success),
        }
