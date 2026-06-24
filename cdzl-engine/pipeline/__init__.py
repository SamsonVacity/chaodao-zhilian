"""
PlotPilot Engine Pipeline — 写作流水线系统

10-step chapter writing pipeline:
  load_state → compile_context → build_beat_contract → generate_prompt
  → invoke_llm → prose_compose → apply_foreshadows → quality_guardrails
  → save_checkpoint → update_evolution
"""

from .base import PipelineStep, PipelineContext, StoryPipeline, PipelineResult, StepResult
from .beat_contracts import BeatType, BeatItem, BeatContract, BeatContractBuilder, beat_to_prompt_fragment, build_default_beats
from .context import PipelineContextAssembler
from .prose_composer import ProseComposer
from .recovery import PipelineRecovery, RecoveryAction
from .telemetry import PipelineTelemetry, StepTiming
from .generation_prompt_builder import GenerationPromptBuilder, PromptAssembly

__all__ = [
    "PipelineStep", "PipelineContext", "StoryPipeline", "PipelineResult", "StepResult",
    "BeatType", "BeatItem", "BeatContract", "BeatContractBuilder",
    "beat_to_prompt_fragment", "build_default_beats",
    "PipelineContextAssembler", "ProseComposer",
    "PipelineRecovery", "RecoveryAction",
    "PipelineTelemetry", "StepTiming",
    "GenerationPromptBuilder", "PromptAssembly",
]
