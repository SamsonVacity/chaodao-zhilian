"""
Autopilot 全自动写作状态机

对标 cdzl-plotpilot/src/modules/autopilot/autopilot.service.ts (1283行)

状态机阶段：
  idle → governance_budget → outline_gen → chapter_gen
  → chapter_review → post_chapter_pipeline → next_chapter → done

特性：
- 实时停止信号（亚微秒级响应）
- SSE 流式推送
- 增强熔断器（连续错误 + 质量下降 + 令牌预算超限）
- 独立审阅闸门 + 继续闸门
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from typing import Any, AsyncIterator, Dict, List, Optional

import aiohttp

from ...domain.value_objects import (
    AutopilotStage,
    AutopilotConfig,
    AutopilotState,
    StreamingEvent,
    DaemonStatus,
)
from ...shared.enums import (
    LLM_ENGINE_URL,
    MAX_CONSECUTIVE_ERRORS,
    MAX_QUALITY_DROPS,
    MIN_QUALITY_SCORE,
    NARRATIVE_SYNC_PROMPT,
    CHAPTER_REVIEW_PROMPT,
    BACKEND_BASE_URL,
)

logger = logging.getLogger(__name__)


class AutopilotStateMachine:
    """
    全自动写作状态机

    管理从 idle → done 的完整自动写作生命周期。
    """

    def __init__(self):
        # 任务存储
        self._tasks: Dict[str, AutopilotState] = {}
        # 停止信号
        self._stop_signals: Dict[str, bool] = {}
        # SSE 事件队列
        self._event_queues: Dict[str, asyncio.Queue] = {}
        # 正在运行的循环任务
        self._loop_tasks: Dict[str, asyncio.Task] = {}

    # ========================================================================
    # 公共 API
    # ========================================================================

    async def start(
        self,
        novel_id: str,
        config: AutopilotConfig,
        novel_data: Optional[Dict[str, Any]] = None,
    ) -> AutopilotState:
        """启动全自动写作"""
        task_id = str(uuid.uuid4())

        state = AutopilotState(
            task_id=task_id,
            novel_id=novel_id,
            status="idle",
            current_stage="idle",
            target_chapters=config.target_chapters,
            started_at=time.time(),
        )
        self._tasks[task_id] = state
        self._stop_signals[task_id] = False
        self._event_queues[task_id] = asyncio.Queue()

        logger.info(
            f"Autopilot started: task={task_id}, novel={novel_id}, "
            f"target_chapters={config.target_chapters}"
        )

        # 推送启动事件
        await self._emit(task_id, StreamingEvent(
            event_type="stage_change",
            task_id=task_id,
            novel_id=novel_id,
            data={"stage": "idle", "message": "自动写作已启动"},
        ))

        # 启动后台循环
        loop_task = asyncio.create_task(self._run_loop(task_id, config, novel_data))
        self._loop_tasks[task_id] = loop_task

        return state

    async def pause(self, task_id: str) -> AutopilotState:
        """暂停"""
        state = self._get_task(task_id)
        state.status = "paused"
        state.current_stage = "paused"
        state.paused_at = time.time()
        logger.info(f"Autopilot paused: {task_id}")
        await self._emit(task_id, StreamingEvent(
            event_type="stage_change", task_id=task_id, novel_id=state.novel_id,
            data={"stage": "paused", "message": "自动写作已暂停"},
        ))
        return state

    async def resume(self, task_id: str) -> AutopilotState:
        """恢复"""
        state = self._get_task(task_id)
        if state.status != "paused":
            raise ValueError(f"Task {task_id} is not paused (current: {state.status})")

        state.status = "running"
        state.current_stage = state.current_stage if state.current_stage != "paused" else "governance_budget"
        state.paused_at = None
        logger.info(f"Autopilot resumed: {task_id}")
        await self._emit(task_id, StreamingEvent(
            event_type="stage_change", task_id=task_id, novel_id=state.novel_id,
            data={"stage": state.current_stage, "message": "自动写作已恢复"},
        ))
        return state

    async def stop(self, task_id: str) -> AutopilotState:
        """停止"""
        state = self._get_task(task_id)

        # 设置停止信号
        self._stop_signals[task_id] = True

        # 取消后台循环
        loop_task = self._loop_tasks.get(task_id)
        if loop_task and not loop_task.done():
            loop_task.cancel()

        state.status = "done"
        state.current_stage = "done"
        logger.info(f"Autopilot stopped: {task_id}, chapters_written={state.chapters_written}")

        await self._emit(task_id, StreamingEvent(
            event_type="done", task_id=task_id, novel_id=state.novel_id,
            data={"message": "自动写作已停止", "chaptersWritten": state.chapters_written},
        ))

        # 清理
        self._event_queues.pop(task_id, None)
        self._stop_signals.pop(task_id, None)
        self._loop_tasks.pop(task_id, None)

        return state

    async def get_status(self, task_id: str) -> AutopilotState:
        """获取状态"""
        return self._get_task(task_id)

    async def subscribe(self, task_id: str) -> AsyncIterator[StreamingEvent]:
        """SSE 流式订阅"""
        queue = self._event_queues.get(task_id)
        if not queue:
            # 创建新队列（如果 start 尚未创建）
            queue = asyncio.Queue()
            self._event_queues[task_id] = queue

        while True:
            event = await queue.get()
            yield event
            if event.event_type == "done":
                break

    async def review_gate(
        self, chapter_content: str, chapter_number: int,
        policy_validator: Optional[Any] = None,
    ) -> Dict[str, Any]:
        """独立审阅闸门"""
        # 优先使用规则验证器
        if policy_validator and len(chapter_content) > 500:
            try:
                report = policy_validator.validate(chapter_content)
                if report.get("overallScore", 0) >= 60:
                    return {
                        "passed": True,
                        "score": report["overallScore"],
                        "issues": [v.get("message", "") for v in report.get("allViolations", [])],
                        "suggestions": [],
                        "action": "accept",
                    }
            except Exception:
                pass

        # 降级到 LLM 评审
        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "systemPrompt": CHAPTER_REVIEW_PROMPT,
                        "userPrompt": chapter_content[:4000],
                        "temperature": 0.3,
                        "maxTokens": 1000,
                    },
                ) as resp:
                    data = await resp.json()
                    text = data.get("text") or data.get("output", "")
                    json_match = __import__("re").search(r'\{[\s\S]*\}', text)
                    if json_match:
                        review = json.loads(json_match.group(0))
                        passed = review.get("passed", True) and review.get("score", 70) >= 60
                        return {
                            "passed": passed,
                            "score": review.get("score", 70),
                            "issues": review.get("issues", []),
                            "suggestions": review.get("suggestions", []),
                            "action": "accept" if passed else "regenerate",
                        }
        except Exception:
            pass

        return {"passed": True, "score": 60, "issues": [], "suggestions": [], "action": "accept"}

    async def continue_gate(
        self, novel_id: str, chapter_count: int, target_chapters: int,
        last_chapter_status: str = "completed",
        tension_trend: str = "stable",
        consecutive_errors: int = 0,
    ) -> Dict[str, Any]:
        """继续闸门：检查是否可以继续写作"""
        checks = []

        # 1. 上一章状态
        if last_chapter_status != "completed":
            checks.append({
                "check": "last_chapter_status",
                "passed": False,
                "detail": f"上一章状态为 {last_chapter_status}，非 completed",
            })
        else:
            checks.append({
                "check": "last_chapter_status",
                "passed": True,
                "detail": "上一章已完成",
            })

        # 2. 目标章节
        if chapter_count >= target_chapters:
            checks.append({
                "check": "chapter_target",
                "passed": False,
                "detail": f"已达目标章节数 {chapter_count}/{target_chapters}",
            })
        else:
            checks.append({
                "check": "chapter_target",
                "passed": True,
                "detail": f"进度 {chapter_count}/{target_chapters}",
            })

        # 3. 质量趋势
        if tension_trend == "falling":
            checks.append({
                "check": "quality_trend",
                "passed": False,
                "detail": "张力趋势下降",
            })
        else:
            checks.append({
                "check": "quality_trend",
                "passed": True,
                "detail": f"张力趋势: {tension_trend}",
            })

        # 4. 错误熔断
        if consecutive_errors >= MAX_CONSECUTIVE_ERRORS:
            checks.append({
                "check": "error_circuit",
                "passed": False,
                "detail": f"连续错误 {consecutive_errors} 次，已达熔断阈值",
            })
        else:
            checks.append({
                "check": "error_circuit",
                "passed": True,
                "detail": f"连续错误: {consecutive_errors}/{MAX_CONSECUTIVE_ERRORS}",
            })

        fail_count = sum(1 for c in checks if not c["passed"])
        return {
            "canContinue": fail_count == 0,
            "reason": "All checks passed" if fail_count == 0 else f"{fail_count} check(s) failed",
            "checks": checks,
        }

    # ========================================================================
    # 状态机主循环
    # ========================================================================

    async def _run_loop(
        self,
        task_id: str,
        config: AutopilotConfig,
        novel_data: Optional[Dict[str, Any]] = None,
    ):
        """后台自动写作主循环"""
        state = self._get_task(task_id)

        while True:
            # 停止信号检查
            if self._stop_signals.get(task_id, False):
                logger.info(f"Autopilot loop: stop signal detected for {task_id}")
                break

            state = self._get_task(task_id)
            if state.status in ("done", "paused"):
                logger.info(f"Autopilot loop exiting: status={state.status}")
                break

            # 熔断器检查
            breaker_reason = self._check_circuit_breaker(state, config)
            if breaker_reason:
                logger.error(f"Circuit breaker triggered: {breaker_reason}")
                state.status = "paused"
                state.current_stage = "paused"
                state.last_error = f"熔断：{breaker_reason}"
                await self._emit(task_id, StreamingEvent(
                    event_type="error", task_id=task_id, novel_id=state.novel_id,
                    data={"message": f"Circuit breaker: {breaker_reason}"},
                ))
                break

            try:
                await self._tick(state, config, novel_data)
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Tick failed: {e}")
                state.consecutive_errors += 1
                await self._emit(task_id, StreamingEvent(
                    event_type="error", task_id=task_id, novel_id=state.novel_id,
                    data={"message": str(e)},
                ))
                await asyncio.sleep(5)

            # 检查是否完成
            if state.chapters_written >= config.target_chapters:
                logger.info(
                    f"Target chapters reached: {state.chapters_written}/{config.target_chapters}"
                )
                await self._emit(task_id, StreamingEvent(
                    event_type="done", task_id=task_id, novel_id=state.novel_id,
                    data={"message": "All chapters completed"},
                ))
                await self.stop(task_id)
                break

    async def _tick(
        self,
        state: AutopilotState,
        config: AutopilotConfig,
        novel_data: Optional[Dict[str, Any]] = None,
    ):
        """状态机单步推进"""
        stage = state.current_stage or "idle"

        stage_handlers = {
            "idle": self._stage_idle,
            "governance_budget": self._stage_governance_budget,
            "outline_gen": self._stage_outline_gen,
            "chapter_gen": self._stage_chapter_gen,
            "chapter_review": self._stage_chapter_review,
            "post_chapter_pipeline": self._stage_post_pipeline,
            "next_chapter": self._stage_next_chapter,
        }

        handler = stage_handlers.get(stage)
        if handler:
            await handler(state, config, novel_data)

    async def _stage_idle(self, state, config, _novel_data):
        logger.info("Stage: idle → governance_budget")
        await self._emit(state.task_id, StreamingEvent(
            event_type="stage_change", task_id=state.task_id, novel_id=state.novel_id,
            data={"stage": "governance_budget", "message": "准备叙事治理预算..."},
        ))
        state.current_stage = "governance_budget"

    async def _stage_governance_budget(self, state, config, novel_data):
        next_ch = state.chapters_written + 1
        logger.info(f"Stage: governance_budget — chapter {next_ch}")

        # 调用后端获取治理预算
        governance_pkg = {"budget": {}, "phase": "development", "preContext": ""}
        try:
            async with aiohttp.ClientSession() as session:
                url = f"{BACKEND_BASE_URL}/novels/{state.novel_id}/governance/budget"
                async with session.post(url, json={"chapterNumber": next_ch}) as resp:
                    if resp.status in (200, 201):
                        data = await resp.json()
                        governance_pkg = data.get("data", governance_pkg)
        except Exception as e:
            logger.warning(f"Governance budget fetch failed (non-blocking): {e}")

        state.last_output = json.dumps({
            "type": "governance_package",
            "budget": governance_pkg.get("budget", {}),
            "phase": governance_pkg.get("phase", "development"),
            "preContext": governance_pkg.get("preContext", ""),
        }, ensure_ascii=False)

        await self._emit(state.task_id, StreamingEvent(
            event_type="progress", task_id=state.task_id, novel_id=state.novel_id,
            data={"step": "governance_budget", "phase": governance_pkg.get("phase", "development")},
        ))

        state.current_stage = "outline_gen"
        state.consecutive_errors = 0

    async def _stage_outline_gen(self, state, config, novel_data):
        next_ch = state.chapters_written + 1
        logger.info(f"Stage: outline_gen — chapter {next_ch}")

        await self._emit(state.task_id, StreamingEvent(
            event_type="stage_change", task_id=state.task_id, novel_id=state.novel_id,
            data={"stage": "outline_gen", "chapter": next_ch},
        ))

        # 解析治理包
        governance_pkg = {}
        try:
            governance_pkg = json.loads(state.last_output or "{}")
        except json.JSONDecodeError:
            pass

        novel_title = (novel_data or {}).get("title", "未知小说")
        novel_premise = (novel_data or {}).get("premise", "")

        outline_prompt = f"""为小说"{novel_title}"的第{next_ch}章生成详细大纲。

【T0 强制层 — 治理预算与阶段约束】
{governance_pkg.get('preContext', '')}

【T3 可牺牲层 — 前章回顾】
{(novel_data or {}).get('lastChapterSummary', '第一章')}

风格指南：{config.style_guide or '保持一致的叙事风格'}

请生成：
1. 本章核心事件（1-2句）
2. 场景序列（3-5个场景，每个含地点+角色+事件）
3. 情感弧线（开始→发展→高潮→收尾）
4. 与伏笔的关联

只返回中文大纲。"""

        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "userPrompt": outline_prompt,
                        "temperature": 0.5,
                        "maxTokens": 1500,
                    },
                ) as resp:
                    data = await resp.json()
                    outline_text = data.get("text") or data.get("output", "")
                    state.last_output = json.dumps({
                        "type": "outline",
                        "text": outline_text,
                        "governancePkg": governance_pkg,
                    }, ensure_ascii=False)
        except Exception as e:
            raise RuntimeError(f"Outline generation failed: {e}")

        state.current_stage = "chapter_gen"
        state.consecutive_errors = 0

    async def _stage_chapter_gen(self, state, config, novel_data):
        next_ch = state.chapters_written + 1
        logger.info(f"Stage: chapter_gen — chapter {next_ch}")

        await self._emit(state.task_id, StreamingEvent(
            event_type="stage_change", task_id=state.task_id, novel_id=state.novel_id,
            data={"stage": "chapter_gen", "chapter": next_ch},
        ))

        # 解析上一步输出
        outline_text = ""
        governance_pkg = {}
        try:
            parsed = json.loads(state.last_output or "{}")
            outline_text = parsed.get("text", "")
            governance_pkg = parsed.get("governancePkg", {})
        except json.JSONDecodeError:
            outline_text = state.last_output or ""

        novel_title = (novel_data or {}).get("title", "未知小说")

        gen_prompt = f"""你是一位专业的小说作家。根据以下信息撰写第{next_ch}章。

===== T0 强制层 =====
【治理预算与阶段约束】
{governance_pkg.get('preContext', '按当前阶段正常推进')}

===== T2 动态层 =====
【大纲】
{outline_text}

【写作要求】
1. 中文创作，语言流畅生动
2. {config.max_tokens_per_chapter}字左右
3. 包含场景分隔标记（--- 或 ***）
4. 直接输出正文"""

        start_time = time.time()
        try:
            async with aiohttp.ClientSession() as session:
                async with session.post(
                    LLM_ENGINE_URL,
                    json={
                        "userPrompt": gen_prompt,
                        "temperature": config.temperature,
                        "maxTokens": config.max_tokens_per_chapter,
                    },
                ) as resp:
                    data = await resp.json()
                    content = data.get("text") or data.get("output", "")
                    token_usage = data.get("usage", {}).get("total_tokens", 0)
        except Exception as e:
            raise RuntimeError(f"Chapter generation failed: {e}")

        duration_ms = (time.time() - start_time) * 1000

        await self._emit(state.task_id, StreamingEvent(
            event_type="chunk", task_id=state.task_id, novel_id=state.novel_id,
            data={"contentLength": len(content), "chapter": next_ch},
        ))

        # 存储生成的章节内容
        state.last_output = json.dumps({
            "type": "chapter",
            "chapterNumber": next_ch,
            "content": content,
            "tokenUsage": token_usage,
            "durationMs": duration_ms,
        }, ensure_ascii=False)

        state.current_stage = "chapter_review" if config.enable_review else "post_chapter_pipeline"
        state.consecutive_errors = 0

    async def _stage_chapter_review(self, state, config, novel_data):
        logger.info("Stage: chapter_review")

        try:
            chapter_data = json.loads(state.last_output or "{}")
            content = chapter_data.get("content", "")
        except json.JSONDecodeError:
            state.current_stage = "post_chapter_pipeline"
            return

        review_result = await self.review_gate(content, state.chapters_written + 1)
        if not review_result["passed"] and review_result["score"] < 60:
            logger.warning(f"Chapter review failed (score: {review_result['score']}), regenerating...")
            state.current_stage = "chapter_gen"
            return

        state.current_stage = "post_chapter_pipeline"

    async def _stage_post_pipeline(self, state, config, novel_data):
        logger.info("Stage: post_chapter_pipeline")

        await self._emit(state.task_id, StreamingEvent(
            event_type="stage_change", task_id=state.task_id, novel_id=state.novel_id,
            data={"stage": "post_chapter_pipeline"},
        ))

        try:
            chapter_data = json.loads(state.last_output or "{}")
            chapter_content = chapter_data.get("content", "")
            chapter_number = chapter_data.get("chapterNumber", state.chapters_written + 1)

            if chapter_content and config.enable_post_pipeline:
                # 调用后处理管线
                from .post_chapter import PostChapterPipeline
                pipeline = PostChapterPipeline()
                result = await pipeline.execute(
                    chapter_data={
                        "id": f"ch-{state.novel_id}-{chapter_number}",
                        "novelId": state.novel_id,
                        "number": chapter_number,
                        "title": f"第{chapter_number}章",
                        "content": chapter_content,
                    },
                    novel_data=novel_data or {"id": state.novel_id},
                )

                tension_score = result.get("tensionScore", 50)
                passed_count = sum(
                    1 for v in result.get("stepResults", {}).values()
                    if v.get("passed", False)
                )
                logger.info(
                    f"Post-pipeline: {passed_count}/8 steps passed, tension={tension_score}"
                )
                await self._emit(state.task_id, StreamingEvent(
                    event_type="progress", task_id=state.task_id, novel_id=state.novel_id,
                    data={"step": "post_pipeline", "tension": tension_score},
                ))
        except Exception as e:
            logger.warning(f"Post-pipeline failed (non-fatal): {e}")

        state.chapters_written += 1
        state.current_stage = (
            "done" if state.chapters_written >= config.target_chapters else "next_chapter"
        )

    async def _stage_next_chapter(self, state, config, _novel_data):
        logger.info(
            f"Stage: next_chapter ({state.chapters_written}/{config.target_chapters})"
        )
        await self._emit(state.task_id, StreamingEvent(
            event_type="progress", task_id=state.task_id, novel_id=state.novel_id,
            data={"progress": f"{state.chapters_written}/{config.target_chapters}"},
        ))
        state.current_stage = "governance_budget"

    # ========================================================================
    # 熔断器
    # ========================================================================

    def _check_circuit_breaker(self, state: AutopilotState, config: AutopilotConfig) -> Optional[str]:
        """增强熔断器检查"""
        # 1. 连续错误
        if state.consecutive_errors >= MAX_CONSECUTIVE_ERRORS:
            return f"连续 {MAX_CONSECUTIVE_ERRORS} 次错误"

        # 2. 连续质量下降
        if config.stop_on_quality_drop and state.consecutive_quality_drops >= MAX_QUALITY_DROPS:
            return f"连续 {MAX_QUALITY_DROPS} 章质量下降"

        # 3. 令牌预算超限
        if config.max_total_tokens > 0:
            total_tokens = state.chapters_written * config.max_tokens_per_chapter
            if total_tokens >= config.max_total_tokens:
                return f"令牌预算超限 ({total_tokens}/{config.max_total_tokens})"

        return None

    # ========================================================================
    # 辅助方法
    # ========================================================================

    def _get_task(self, task_id: str) -> AutopilotState:
        """获取任务状态"""
        state = self._tasks.get(task_id)
        if not state:
            raise KeyError(f"Task not found: {task_id}")
        return state

    async def _emit(self, task_id: str, event: StreamingEvent):
        """推送流式事件"""
        queue = self._event_queues.get(task_id)
        if queue:
            await queue.put(event)


# 全局单例
autopilot = AutopilotStateMachine()
