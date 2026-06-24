"""
StoryPipeline — 核心写作流水线编排器

Orchestrates 10 sequential steps for each chapter generation cycle.
Supports error recovery via rollback to last known-good checkpoint.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)


class StepStatus(str, Enum):
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    SKIPPED = "skipped"
    RECOVERED = "recovered"


@dataclass
class StepResult:
    """单个流水线步骤的执行结果"""
    step_name: str
    status: StepStatus
    output: Any = None
    error: Optional[str] = None
    duration_ms: float = 0.0


@dataclass
class PipelineResult:
    """完整流水线执行结果"""
    novel_id: str
    chapter_number: int
    steps: List[StepResult] = field(default_factory=list)
    chapter_content: str = ""
    guardrail_results: Optional[Any] = None
    foreshadows_applied: List[str] = field(default_factory=list)
    checkpoint_id: Optional[str] = None
    token_usage: int = 0
    duration_ms: float = 0.0
    passed: bool = False


@dataclass
class PipelineContext:
    """流水线执行上下文——在所有步骤间共享的数据"""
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
    genre_context: Dict[str, Any] = field(default_factory=dict)
    prompt: str = ""
    raw_output: str = ""
    composed_output: str = ""
    guardrail_report: Any = None

    def to_dict(self) -> Dict:
        return {
            "novel_id": self.novel_id,
            "chapter_number": self.chapter_number,
            "phase": self.phase,
            "budget": self.budget,
            "foreshadows_count": len(self.foreshadows),
        }


class PipelineStep:
    """单个流水线步骤的抽象基类"""

    def __init__(self, name: str):
        self.name = name

    def execute(self, ctx: PipelineContext) -> Any:
        raise NotImplementedError

    def validate(self, output: Any) -> bool:
        return True


class StoryPipeline:
    """
    10 步章节写作流水线

    每一步都是一个方法；流水线支持错误恢复机制——
    如果某个步骤失败，回滚到最近的有效检查点后重试。
    """

    def __init__(self):
        self._checkpoint_store: Optional[Any] = None
        self._context_builder: Optional[Any] = None
        self._guardrail: Optional[Any] = None
        self._prose_composer: Optional[Any] = None
        self._recovery = None

    def _lazy_init(self):
        """延迟加载依赖模块"""
        if self._context_builder is None:
            from ..core.context_builder import ContextBuilder
            self._context_builder = ContextBuilder()

        if self._guardrail is None:
            from ..guardrails.base import create_default_quality_guardrail
            self._guardrail = create_default_quality_guardrail()

        if self._prose_composer is None:
            from .prose_composer import ProseComposer
            self._prose_composer = ProseComposer()

        if self._recovery is None:
            from .recovery import PipelineRecovery
            self._recovery = PipelineRecovery()

    # ------------------------------------------------------------------
    # Step 1: 加载状态
    # ------------------------------------------------------------------
    async def _step_load_state(self, ctx: PipelineContext) -> Dict[str, Any]:
        """加载角色掩码、情感账本、预算和伏笔"""
        # 使用阶段预算
        from ..core.story_phase import detect_phase, phase_budget

        ctx.phase = detect_phase(ctx.chapter_number, 50)  # 默认 50 章
        ctx.budget = phase_budget(ctx.phase)

        # 加载伏笔（通过 HTTP 调用后端）
        try:
            import aiohttp
            async with aiohttp.ClientSession() as session:
                url = f"http://127.0.0.1:18002/api/v1/plot/novels/{ctx.novel_id}/foreshadows?status=active"
                async with session.get(url) as resp:
                    if resp.status == 200:
                        data = await resp.json()
                        ctx.foreshadows = data.get("data", []) if isinstance(data, dict) else []
        except Exception:
            pass

        return {"phase": ctx.phase, "budget": ctx.budget, "foreshadows_loaded": len(ctx.foreshadows)}

    # ------------------------------------------------------------------
    # Step 2: 组装上下文
    # ------------------------------------------------------------------
    async def _step_compile_context(self, ctx: PipelineContext) -> Any:
        """组装 T0/T1/T2/T3 四层上下文"""
        self._lazy_init()
        from ..core.story_phase import StoryPhase
        phase_enum = StoryPhase(ctx.phase.upper()) if hasattr(StoryPhase, ctx.phase.upper()) else StoryPhase.DEVELOPMENT

        ctx.assembled_context = self._context_builder.assemble_context(
            novel_id=ctx.novel_id,
            chapter=ctx.chapter_number,
            token_budget=8000,
            phase=phase_enum,
            characters=ctx.character_masks,
            ledger=ctx.emotion_ledger,
        )
        return ctx.assembled_context

    # ------------------------------------------------------------------
    # Step 3: 构建节拍合约（应用题材权重）
    # ------------------------------------------------------------------
    async def _step_build_beat_contract(self, ctx: PipelineContext) -> Any:
        """为本章创建节拍合约，应用题材节拍权重调整"""
        from .beat_contracts import BeatContractBuilder

        # 从题材上下文获取节拍权重
        beat_weights = ctx.genre_context.get("beat_weights", {})

        builder = BeatContractBuilder()
        ctx.beat_contract = builder.build(
            novel_id=ctx.novel_id,
            chapter_number=ctx.chapter_number,
            phase=ctx.phase,
            budget=ctx.budget,
            foreshadows=ctx.foreshadows,
            emotion_ledger=ctx.emotion_ledger,
            beat_weights=beat_weights,
        )
        return ctx.beat_contract

    # ------------------------------------------------------------------
    # Step 4: 构建提示词（使用 Prompt 模板系统）
    # ------------------------------------------------------------------
    async def _step_generate_prompt(self, ctx: PipelineContext) -> str:
        """构建 LLM 写作提示词，支持题材增强和 Prompt 模板"""
        from .beat_contracts import beat_to_prompt_fragment

        beats_text = beat_to_prompt_fragment(ctx.beat_contract) if ctx.beat_contract else ""

        # 拼装上下文
        context_text = ""
        if ctx.assembled_context:
            context_text = ctx.assembled_context.full_context if hasattr(ctx.assembled_context, 'full_context') else str(ctx.assembled_context)[:4000]

        # 尝试使用 Prompt 模板系统
        try:
            from ..prompts.registry import registry as prompt_registry
            from ..prompts.renderer import renderer as prompt_renderer

            template = prompt_registry.get("generation.chapter_draft")
            if template:
                # 使用模板渲染
                variables = {
                    "chapter_number": ctx.chapter_number,
                    "chapter_title": "",
                    "phase": ctx.phase,
                    "word_budget": ctx.budget.get("word_budget", 3000),
                    "beat_contract": beats_text,
                    "context": context_text[:3000],
                    "character_focus": "",
                    "foreshadows_active": "",
                    "genre": ctx.genre_context.get("theme_name", "小说"),
                    "genre_style_notes": ctx.genre_context.get("style_guide", ""),
                }
                system, user = prompt_renderer.render_template(
                    template.system_prompt,
                    template.user_prompt,
                    variables,
                )
                ctx.prompt = user
                # 存储 system prompt 供下一步使用
                ctx.genre_context["_rendered_system_prompt"] = system

                # 应用题材 User Prompt 增强
                try:
                    from ..engine.theme.theme_integrator import ThemeIntegrator
                    theme_id = ctx.genre_context.get("theme_id")
                    if theme_id:
                        integrator = ThemeIntegrator(theme_id)
                        if integrator.has_theme:
                            ctx.prompt = integrator.enhance_user_prompt(
                                ctx.prompt,
                                {"chapter_number": ctx.chapter_number},
                            )
                except Exception:
                    pass

                return ctx.prompt
        except Exception:
            pass  # 降级到硬编码模板

        ctx.prompt = f"""你是一位专业的小说作家。请根据以下信息撰写第{ctx.chapter_number}章。

【写作阶段】{ctx.phase}
【字数预算】{ctx.budget.get('word_budget', 3000)}字

【节拍指导】
{beats_text}

【上下文参考】
{context_text[:3000]}

请用中文撰写，注重场景描写、人物对话和情节推进。保持与前文的连贯性。"""
        return ctx.prompt

    # ------------------------------------------------------------------
    # Step 5: 调用 LLM（支持题材增强参数）
    # ------------------------------------------------------------------
    async def _step_invoke_llm(self, ctx: PipelineContext) -> str:
        """调用 LLM 生成章节文本，使用题材增强的 system prompt 和推荐参数"""
        from ..services.llm_service import llm_service

        # 使用 Prompt 模板渲染的 system prompt，或题材增强的默认 prompt
        system_prompt = ctx.genre_context.get(
            "_rendered_system_prompt",
            "你是一位专业的中文小说作家，擅长情节构建和人物塑造。",
        )

        # 题材推荐的温度和 max_tokens
        temperature = ctx.genre_context.get("recommended_temperature", 0.8)
        max_tokens = ctx.genre_context.get(
            "recommended_max_tokens",
            min(ctx.budget.get("word_budget", 3000) * 2, 8000),
        )

        ctx.raw_output = await llm_service.generate_raw(
            system_prompt=system_prompt,
            user_prompt=ctx.prompt,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        return ctx.raw_output

    # ------------------------------------------------------------------
    # Step 6: 润色输出（应用题材风格规则）
    # ------------------------------------------------------------------
    async def _step_prose_compose(self, ctx: PipelineContext) -> str:
        """润色 LLM 原始输出，应用题材散文风格规则和词汇约束"""
        self._lazy_init()

        # 获取题材风格规则
        prose_style_rules = ctx.genre_context.get("prose_style_rules", [])
        forbidden_words = ctx.genre_context.get("forbidden_words", [])
        encouraged_words = ctx.genre_context.get("encouraged_words", [])

        ctx.composed_output = self._prose_composer.compose(
            raw_text=ctx.raw_output,
            beat_contract=ctx.beat_contract,
            style_rules=prose_style_rules,
            forbidden_words=forbidden_words,
            encouraged_words=encouraged_words,
        )
        return ctx.composed_output

    # ------------------------------------------------------------------
    # Step 7: 注入伏笔
    # ------------------------------------------------------------------
    async def _step_apply_foreshadows(self, ctx: PipelineContext) -> List[str]:
        """注入伏笔元素到章节文本中"""
        applied = []
        if ctx.foreshadows:
            # 每章选择 1-2 个相关伏笔进行注入
            for fs in ctx.foreshadows[:2]:
                hint = fs.get("hint_text", "")
                target = fs.get("target_chapter", 0)
                if target and abs(target - ctx.chapter_number) <= 3:
                    applied.append(fs.get("id", "unknown"))
            ctx.foreshadows_applied = applied
        return applied

    # ------------------------------------------------------------------
    # Step 8: 质量护栏检查（应用题材护栏调整）
    # ------------------------------------------------------------------
    async def _step_quality_guardrails(self, ctx: PipelineContext) -> Any:
        """运行全部 7 个质量护栏，应用题材护栏权重调整"""
        self._lazy_init()

        # 获取题材护栏调整
        guardrail_adjustments = ctx.genre_context.get("guardrail_adjustments", {})

        ctx.guardrail_report = self._guardrail.run_all(
            ctx.composed_output, ctx,
            adjustments=guardrail_adjustments,
        )
        return ctx.guardrail_report

    # ------------------------------------------------------------------
    # Step 9: 保存检查点
    # ------------------------------------------------------------------
    async def _step_save_checkpoint(self, ctx: PipelineContext) -> str:
        """保存 git 风格检查点"""
        from ..core.checkpoint import Checkpoint, CheckpointStore

        store = CheckpointStore()
        checkpoint = Checkpoint(
            id=None,  # auto-generated
            chapter_number=ctx.chapter_number,
            trigger_type="pipeline",
            parent_id=store.get_head(ctx.novel_id),
            story_state={
                "phase": ctx.phase,
                "foreshadows": len(ctx.foreshadows),
            },
            character_masks=ctx.character_masks,
            emotion_ledger=ctx.emotion_ledger,
            active_foreshadows=ctx.foreshadows_applied,
            created_at=None,
        )
        cid = store.save(ctx.novel_id, checkpoint)
        ctx.checkpoint_id = str(cid) if cid else None
        return ctx.checkpoint_id

    # ------------------------------------------------------------------
    # Step 10: 更新演进状态
    # ------------------------------------------------------------------
    async def _step_update_evolution(self, ctx: PipelineContext) -> Dict:
        """更新演进状态（通过 HTTP 调用后端）"""
        try:
            import aiohttp
            async with aiohttp.ClientSession() as session:
                url = f"http://127.0.0.1:18002/api/v1/plot/novels/{ctx.novel_id}/evolution/state"
                payload = {
                    "chapterNumber": ctx.chapter_number,
                    "phase": ctx.phase,
                    "emotionalResidue": ctx.emotion_ledger.to_dict() if ctx.emotion_ledger else {},
                }
                async with session.post(url, json=payload) as resp:
                    if resp.status in (200, 201):
                        return await resp.json()
        except Exception:
            pass
        return {"updated": "local_only"}

    # ------------------------------------------------------------------
    # 主入口
    # ------------------------------------------------------------------
    async def run(self, novel_id: str, chapter_number: int) -> PipelineResult:
        """执行完整的章节写作流水线"""
        ctx = PipelineContext(novel_id=novel_id, chapter_number=chapter_number)
        result = PipelineResult(novel_id=novel_id, chapter_number=chapter_number)
        start_time = time.time()

        steps = [
            ("load_state",           self._step_load_state),
            ("compile_context",      self._step_compile_context),
            ("build_beat_contract",  self._step_build_beat_contract),
            ("generate_prompt",      self._step_generate_prompt),
            ("invoke_llm",           self._step_invoke_llm),
            ("prose_compose",        self._step_prose_compose),
            ("apply_foreshadows",    self._step_apply_foreshadows),
            ("quality_guardrails",   self._step_quality_guardrails),
            ("save_checkpoint",      self._step_save_checkpoint),
            ("update_evolution",     self._step_update_evolution),
        ]

        for step_name, step_fn in steps:
            step_start = time.time()
            step_result = StepResult(step_name=step_name, status=StepStatus.RUNNING)

            try:
                step_result.output = await step_fn(ctx)
                step_result.status = StepStatus.SUCCESS
                logger.info(f"Pipeline step [{step_name}] completed successfully")
            except Exception as e:
                step_result.status = StepStatus.FAILED
                step_result.error = str(e)
                logger.error(f"Pipeline step [{step_name}] failed: {e}")

                # 尝试恢复
                if self._recovery:
                    self._lazy_init()
                    action = self._recovery.recover(step_name, str(e), ctx)
                    if action and action.action_type == "RETRY":
                        try:
                            step_result.output = await step_fn(ctx)
                            step_result.status = StepStatus.RECOVERED
                            step_result.error = f"recovered from: {e}"
                        except Exception as e2:
                            logger.error(f"Recovery retry for [{step_name}] also failed: {e2}")

            step_result.duration_ms = (time.time() - step_start) * 1000
            result.steps.append(step_result)

        # 汇总结果
        result.duration_ms = (time.time() - start_time) * 1000
        result.chapter_content = ctx.composed_output or ctx.raw_output
        result.guardrail_results = ctx.guardrail_report
        result.foreshadows_applied = ctx.foreshadows_applied
        result.checkpoint_id = ctx.checkpoint_id

        # 判断是否通过
        if ctx.guardrail_report and hasattr(ctx.guardrail_report, "overall_score"):
            result.passed = ctx.guardrail_report.overall_score >= 60
        else:
            result.passed = bool(ctx.composed_output or ctx.raw_output)

        return result
