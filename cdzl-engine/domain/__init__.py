"""
Domain 值对象层 — 引擎核心不变式与业务规则载体

对标 PlotPilot-4.6.0 engine/core/value_objects/
所有值对象使用 frozen dataclass 确保不可变性。
"""

from .value_objects import (
    # 基础标识
    NovelId,
    ChapterId,
    CharacterId,
    # 状态值
    PlotStatus,
    ChapterStatus,
    DaemonStatus,
    AutopilotStage,
    CheckpointType,
    # 数值对象
    WordCount,
    TensionScore,
    QualityScore,
    ProgressValue,
    TokenBudget,
    # 复合值对象
    StoryPhase,
    BeatType,
    ForeshadowSeverity,
    ChangeType,
    StepStatus,
    # 管线值对象
    PipelineStepResult,
    PipelineContext,
    PipelineResult,
    AutopilotConfig,
    AutopilotState,
    StreamingEvent,
    Checkpoint,
    CheckpointHead,
    AITraceSpan,
    AITraceArtifact,
    PipelineWaveState,
    # 引擎值对象
    Memory,
    CharacterContext,
    NovelContext,
    RelationshipContext,
    CharacterStateChange,
    RelationshipChange,
    WorldSettingChange,
    TimelineAdvance,
    GovernanceRule,
    RuleCheckResult,
    ContractResult,
)

__all__ = [
    "NovelId", "ChapterId", "CharacterId",
    "PlotStatus", "ChapterStatus", "DaemonStatus", "AutopilotStage", "CheckpointType",
    "WordCount", "TensionScore", "QualityScore", "ProgressValue", "TokenBudget",
    "StoryPhase", "BeatType", "ForeshadowSeverity", "ChangeType", "StepStatus",
    "PipelineStepResult", "PipelineContext", "PipelineResult",
    "AutopilotConfig", "AutopilotState", "StreamingEvent",
    "Checkpoint", "CheckpointHead", "AITraceSpan", "AITraceArtifact", "PipelineWaveState",
    "Memory", "CharacterContext", "NovelContext", "RelationshipContext",
    "CharacterStateChange", "RelationshipChange", "WorldSettingChange", "TimelineAdvance",
    "GovernanceRule", "RuleCheckResult", "ContractResult",
]
