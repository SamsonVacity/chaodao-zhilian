"""
Story Pipeline Service — 十步生成管线统一入口

封装 pipeline/ 下所有组件，提供统一的章节写作流程：
1. 加载状态 (角色掩码/情感账本/预算/伏笔)
2. 组装上下文 (四层洋葱 T0-T3)
3. 构建节拍合约
4. 生成提示词
5. 调用 LLM
6. 润色输出
7. 注入伏笔
8. 质量护栏检查
9. 保存检查点
10. 更新演进状态

支持：
- 错误恢复（失败步骤回滚到检查点）
- 波次遥测（每步耗时/Token/护栏评分）
- SSE 进度推送
"""

from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger(__name__)


# ============================================================================
# 枚举 & 数据类
# ============================================================================

class StepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    SKIPPED = "skipped"
    RECOVERED = "recovered"


@dataclass
class StepResult:
    """单个管线步骤的执行结果"""
    step_name: str
    status: StepStatus
    output: Any = None
    error: Optional[str] = None
    duration_ms: float = 0.0
    tokens_used: int = 0

    def to_dict(self) -> Dict:
        return {
            "step_name": self.step_name,
            "status": self.status.value,
            "error": self.error,
            "duration_ms": self.duration_ms,
            "tokens_used": self.tokens_used,
        }


@dataclass
class PipelineContext:
    """管线执行上下文——在所有步骤间共享"""
    novel_id: str
    chapter_number: int
    phase: str = "development"
    character_masks: Dict[str, Any] = field(default_factory=dict)
    emotion_ledger: Any = None
    budget: Dict[str, Any] = field(default_factory=dict)
    foreshadows: List[Dict] = field(default_factory=list)
    character_focus: Dict[str, Any] = field(default_factory=dict)
    beat_contract: Any = None
    assembled_context: Any = None
    prompt: str = ""
    raw_output: str = ""
    composed_output: str = ""
    guardrail_report: Any = None
    step_results: Dict[str, Any] = field(default_factory=dict)
    metadata: Dict[str, Any] = field(default_factory=dict)
    error: Optional[str] = None

    def to_dict(self) -> Dict:
        return {
            "novel_id": self.novel_id,
            "chapter_number": self.chapter_number,
            "phase": self.phase,
            "budget": self.budget,
            "foreshadows_count": len(self.foreshadows),
            "has_error": self.error is not None,
        }


@dataclass
class PipelineResult:
    """完整管线执行结果"""
    novel_id: str
    chapter_number: int
    steps: List[StepResult] = field(default_factory=list)
    chapter_content: str = ""
    chapter_title: str = ""
    guardrail_results: Optional[Any] = None
    foreshadows_applied: List[str] = field(default_factory=list)
    checkpoint_id: Optional[str] = None
    token_usage: int = 0
    duration_ms: float = 0.0
    passed: bool = False
    metadata: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {
            "novel_id": self.novel_id,
            "chapter_number": self.chapter_number,
            "chapter_title": self.chapter_title,
            "content_length": len(self.chapter_content),
            "steps": [s.to_dict() for s in self.steps],
            "token_usage": self.token_usage,
            "duration_ms": self.duration_ms,
            "passed": self.passed,
            "metadata": self.metadata,
        }


# ============================================================================
# StoryPipelineService
# ============================================================================

class StoryPipelineService:
    """
    十步章节写作管线统一入口

    封装 pipeline/ 下所有组件的调用，提供简洁的 run() 接口。
    """

    def __init__(self):
        self._pipeline = None  # 延迟加载 StoryPipeline

    def _get_pipeline(self):
        """延迟加载底层管线"""
        if self._pipeline is None:
            from pipeline.base import StoryPipeline
            self._pipeline = StoryPipeline()
        return self._pipeline

    async def run(
        self,
        novel_id: str,
        chapter_number: int,
        character_masks: Optional[Dict[str, Any]] = None,
        emotion_ledger: Any = None,
        foreshadows: Optional[List[Dict]] = None,
        character_focus: Optional[Dict[str, Any]] = None,
        phase: Optional[str] = None,
        progress_callback: Optional[Callable] = None,
    ) -> PipelineResult:
        """
        执行完整的章节写作管线

        Args:
            novel_id: 小说 ID
            chapter_number: 章节号
            character_masks: 角色掩码（角色→状态）
            emotion_ledger: 情感账本
            foreshadows: 活跃伏笔列表
            character_focus: 角色关注
            phase: 写作阶段（自动检测）
            progress_callback: 进度回调 async fn(step_name, status)

        Returns:
            PipelineResult
        """
        start_time = time.time()
        result = PipelineResult(novel_id=novel_id, chapter_number=chapter_number)

        # 初始化上下文
        ctx = PipelineContext(
            novel_id=novel_id,
            chapter_number=chapter_number,
            character_masks=character_masks or {},
            emotion_ledger=emotion_ledger,
            foreshadows=foreshadows or [],
            character_focus=character_focus or {},
            phase=phase or "development",
        )

        # 获取底层管线
        pipeline = self._get_pipeline()

        # 定义步骤
        steps = [
            ("load_state",           pipeline._step_load_state),
            ("compile_context",      pipeline._step_compile_context),
            ("build_beat_contract",  pipeline._step_build_beat_contract),
            ("generate_prompt",      pipeline._step_generate_prompt),
            ("invoke_llm",           pipeline._step_invoke_llm),
            ("prose_compose",        pipeline._step_prose_compose),
            ("apply_foreshadows",    pipeline._step_apply_foreshadows),
            ("quality_guardrails",   pipeline._step_quality_guardrails),
            ("save_checkpoint",      pipeline._step_save_checkpoint),
            ("update_evolution",     pipeline._step_update_evolution),
        ]

        for step_name, step_fn in steps:
            if progress_callback:
                await progress_callback(step_name, "running")

            step_start = time.time()
            step_result = StepResult(step_name=step_name, status=StepStatus.RUNNING)

            try:
                output = await step_fn(ctx)
                step_result.status = StepStatus.SUCCESS
                step_result.output = output
                ctx.step_results[step_name] = output
                logger.info(f"Pipeline step [{step_name}] OK ({step_result.duration_ms:.0f}ms)")

                if progress_callback:
                    await progress_callback(step_name, "success")
            except Exception as e:
                step_result.status = StepStatus.FAILED
                step_result.error = str(e)
                logger.error(f"Pipeline step [{step_name}] FAILED: {e}")

                # 尝试恢复
                try:
                    from pipeline.recovery import PipelineRecovery
                    recovery = PipelineRecovery()
                    action = recovery.recover(step_name, str(e), ctx)
                    if action and action.action_type == "retry":
                        logger.info(f"Retrying step [{step_name}]...")
                        try:
                            output = await step_fn(ctx)
                            step_result.status = StepStatus.RECOVERED
                            step_result.error = f"recovered from: {e}"
                            step_result.output = output
                            ctx.step_results[step_name] = output
                        except Exception as e2:
                            logger.error(f"Recovery retry for [{step_name}] also failed: {e2}")
                except Exception as recovery_err:
                    logger.warning(f"Recovery attempt failed: {recovery_err}")

                if progress_callback:
                    await progress_callback(step_name, "failed")

            step_result.duration_ms = (time.time() - step_start) * 1000
            result.steps.append(step_result)

            # 关键步骤失败 → 中断
            if step_result.status == StepStatus.FAILED and step_name in (
                "invoke_llm", "compile_context"
            ):
                ctx.error = f"Critical step [{step_name}] failed: {step_result.error}"
                break

        # 汇总结果
        result.duration_ms = (time.time() - start_time) * 1000
        result.chapter_content = ctx.composed_output or ctx.raw_output
        result.foreshadows_applied = getattr(ctx, 'foreshadows_applied', [])
        result.checkpoint_id = getattr(ctx, 'checkpoint_id', None)

        # 判断是否通过
        if ctx.guardrail_report:
            score = getattr(ctx.guardrail_report, "overall_score", 60)
            result.passed = score >= 60
            result.guardrail_results = ctx.guardrail_report
        else:
            result.passed = bool(result.chapter_content)

        # 生成章节标题
        if result.passed and result.chapter_content:
            result.chapter_title = await self._generate_title(
                result.chapter_content, chapter_number
            )

        result.metadata = {
            "phase": ctx.phase,
            "budget": ctx.budget,
            "foreshadows_count": len(ctx.foreshadows),
            "error": ctx.error,
        }

        return result

    async def _generate_title(self, content: str, chapter_number: int) -> str:
        """为章节生成标题"""
        try:
            from services.llm_service import llm_service
            prompt = f"为以下小说章节生成一个吸引人的标题（5-15字，只返回标题文本）：\n\n{content[:1500]}"
            result = await llm_service.generate_raw(
                prompt=prompt,
                system_prompt="你是一位专业的小说编辑。",
                temperature=0.6,
                max_tokens=50,
            )
            title = result.strip().replace('"', '').replace('"', '').replace('「', '').replace('」', '')
            return title or f"第{chapter_number}章"
        except Exception:
            return f"第{chapter_number}章"

    async def run_batch(
        self,
        novel_id: str,
        start_chapter: int,
        end_chapter: int,
        progress_callback: Optional[Callable] = None,
    ) -> List[PipelineResult]:
        """批量执行多章管线"""
        results = []
        for ch in range(start_chapter, end_chapter + 1):
            result = await self.run(
                novel_id=novel_id,
                chapter_number=ch,
                progress_callback=progress_callback,
            )
            results.append(result)
            if not result.passed:
                logger.warning(f"Chapter {ch} did not pass guardrails, stopping batch")
                break
        return results


# 单例
story_pipeline_service = StoryPipelineService()
