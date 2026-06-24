"""
Domain 值对象 — 引擎核心业务类型

所有值对象均使用 frozen dataclass，确保：
1. 不可变性 — 创建后不可修改
2. 自验证 — 构造时校验业务规则
3. 值语义 — 相等性基于值而非引用

对标：
- PlotPilot-4.6.0 engine/core/value_objects/checkpoint.py
- cdzl-plotpilot/src/modules/autopilot/autopilot.service.ts (接口定义)
- cdzl-plotpilot/src/modules/autopilot/post-chapter-pipeline.service.ts (管线接口)
- cdzl-plotpilot/src/modules/autopilot/pipeline-persistence.service.ts (持久化接口)
- cdzl-plotpilot/src/modules/generation/engines/*.ts (引擎接口)
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Dict, List, Optional
import time


# ============================================================================
# 基础标识值对象
# ============================================================================

@dataclass(frozen=True)
class NovelId:
    """小说唯一标识"""
    value: str

    def __post_init__(self):
        if not self.value or not self.value.strip():
            raise ValueError("NovelId 不能为空")

    def __str__(self) -> str:
        return self.value


@dataclass(frozen=True)
class ChapterId:
    """章节唯一标识"""
    value: str

    def __post_init__(self):
        if not self.value or not self.value.strip():
            raise ValueError("ChapterId 不能为空")

    def __str__(self) -> str:
        return self.value


@dataclass(frozen=True)
class CharacterId:
    """角色唯一标识"""
    value: str

    def __post_init__(self):
        if not self.value or not self.value.strip():
            raise ValueError("CharacterId 不能为空")

    def __str__(self) -> str:
        return self.value


# ============================================================================
# 状态枚举
# ============================================================================

class PlotStatus(str, Enum):
    """情节状态"""
    DRAFT = "draft"
    OUTLINED = "outlined"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    ARCHIVED = "archived"


class ChapterStatus(str, Enum):
    """章节状态"""
    DRAFT = "draft"
    REVIEW = "review"
    COMPLETED = "completed"
    PUBLISHED = "published"


class DaemonStatus(str, Enum):
    """守护进程状态"""
    IDLE = "idle"
    WRITING = "writing"
    PAUSED = "paused"
    ERROR = "error"
    COMPLETED = "completed"
    STOPPED = "stopped"


class AutopilotStage(str, Enum):
    """全自动写作状态机阶段（对标 autopilot.service.ts PipelineStage）"""
    IDLE = "idle"
    GOVERNANCE_BUDGET = "governance_budget"
    OUTLINE_GEN = "outline_gen"
    CHAPTER_GEN = "chapter_gen"
    CHAPTER_REVIEW = "chapter_review"
    POST_CHAPTER_PIPELINE = "post_chapter_pipeline"
    NEXT_CHAPTER = "next_chapter"
    DONE = "done"
    PAUSED = "paused"
    ERROR = "error"


class CheckpointType(str, Enum):
    """检查点类型"""
    CHAPTER = "CHAPTER"          # 章节完成后自动创建，保留最近 50 个
    ACT = "ACT"                  # 幕切换时创建，永久保留
    MILESTONE = "MILESTONE"      # 大纲变更时创建，永久保留
    MANUAL = "MANUAL"            # 手动创建，保留 30 天


class StepStatus(str, Enum):
    """管线步骤状态"""
    PENDING = "pending"
    RUNNING = "running"
    SUCCESS = "success"
    FAILED = "failed"
    SKIPPED = "skipped"
    RECOVERED = "recovered"


class BeatType(str, Enum):
    """节拍类型"""
    OPENING_HOOK = "opening_hook"
    CONFLICT_ESCALATION = "conflict_escalation"
    REVELATION = "revelation"
    CHARACTER_MOMENT = "character_moment"
    CLIFFHANGER = "cliffhanger"
    RESOLUTION = "resolution"


class ForeshadowSeverity(str, Enum):
    """伏笔严重程度"""
    MINOR = "minor"
    MODERATE = "moderate"
    MAJOR = "major"
    CRITICAL = "critical"


class ChangeType(str, Enum):
    """角色变化类型"""
    GROWTH = "growth"
    REGRESSION = "regression"
    REVELATION = "revelation"
    RELATIONSHIP = "relationship"
    NONE = "none"


class StoryPhase(str, Enum):
    """故事阶段"""
    OPENING = "opening"
    DEVELOPMENT = "development"
    CONVERGENCE = "convergence"
    FINALE = "finale"


# ============================================================================
# 数值对象
# ============================================================================

@dataclass(frozen=True)
class WordCount:
    """字数（去空格后的中文字数）"""
    value: int

    def __post_init__(self):
        if self.value < 0:
            raise ValueError(f"字数不能为负: {self.value}")

    @staticmethod
    def from_text(text: str) -> "WordCount":
        """从文本计算字数（去除空白字符）"""
        import re
        cleaned = re.sub(r'\s', '', text)
        return WordCount(len(cleaned))

    def is_too_short(self, minimum: int = 1000) -> bool:
        return self.value < minimum

    def is_too_long(self, maximum: int = 15000) -> bool:
        return self.value > maximum

    def __str__(self) -> str:
        return f"{self.value}字"


@dataclass(frozen=True)
class TensionScore:
    """张力评分 (0-100)"""
    value: float

    def __post_init__(self):
        if not 0 <= self.value <= 100:
            raise ValueError(f"张力评分必须在 0-100 之间: {self.value}")

    @property
    def level(self) -> str:
        if self.value >= 80:
            return "高"
        elif self.value >= 50:
            return "中"
        else:
            return "低"


@dataclass(frozen=True)
class QualityScore:
    """质量评分 (0-100)"""
    value: float

    def __post_init__(self):
        if not 0 <= self.value <= 100:
            raise ValueError(f"质量评分必须在 0-100 之间: {self.value}")

    @property
    def passed(self) -> bool:
        return self.value >= 60

    @property
    def is_critical(self) -> bool:
        return self.value < 40


@dataclass(frozen=True)
class ProgressValue:
    """进度值 (0.0-1.0)"""
    value: float

    def __post_init__(self):
        if not 0.0 <= self.value <= 1.0:
            raise ValueError(f"进度值必须在 0.0-1.0 之间: {self.value}")

    @property
    def percent(self) -> int:
        return int(self.value * 100)

    def __str__(self) -> str:
        return f"{self.percent}%"


@dataclass(frozen=True)
class TokenBudget:
    """令牌预算"""
    total: int
    used: int = 0

    def __post_init__(self):
        if self.total < 0:
            raise ValueError(f"总预算不能为负: {self.total}")
        if self.used < 0:
            # 使用 object.__setattr__ 绕过 frozen
            object.__setattr__(self, 'used', 0)

    @property
    def remaining(self) -> int:
        return max(0, self.total - self.used)

    @property
    def is_exhausted(self) -> bool:
        return self.total > 0 and self.used >= self.total

    @property
    def usage_rate(self) -> float:
        if self.total == 0:
            return 0.0
        return self.used / self.total


# ============================================================================
# 管线值对象
# ============================================================================

@dataclass(frozen=True)
class PipelineStepResult:
    """单个管线步骤的执行结果"""
    step_name: str
    status: StepStatus
    output: Any = None
    error: Optional[str] = None
    duration_ms: float = 0.0


@dataclass
class PipelineContext:
    """管线执行上下文（可变，在步骤间传递）"""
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
    checkpoint_id: Optional[str] = None
    foreshadows_applied: List[str] = field(default_factory=list)

    def to_dict(self) -> Dict:
        return {
            "novel_id": self.novel_id,
            "chapter_number": self.chapter_number,
            "phase": self.phase,
            "budget": self.budget,
            "foreshadows_count": len(self.foreshadows),
        }


@dataclass
class PipelineResult:
    """完整管线执行结果"""
    novel_id: str
    chapter_number: int
    steps: List[PipelineStepResult] = field(default_factory=list)
    chapter_content: str = ""
    guardrail_results: Optional[Any] = None
    foreshadows_applied: List[str] = field(default_factory=list)
    checkpoint_id: Optional[str] = None
    token_usage: int = 0
    duration_ms: float = 0.0
    passed: bool = False


# ============================================================================
# Autopilot 值对象（对标 autopilot.service.ts）
# ============================================================================

@dataclass
class AutopilotConfig:
    """全自动写作配置"""
    target_chapters: int
    style_guide: str = ""
    outline_id: str = ""
    max_tokens_per_chapter: int = 6000
    temperature: float = 0.7
    enable_review: bool = True
    enable_post_pipeline: bool = True
    stop_on_quality_drop: bool = False
    max_total_tokens: int = 0  # 0=不限


@dataclass
class AutopilotState:
    """全自动写作状态（对标 AutopilotStatus）"""
    task_id: str
    novel_id: str
    status: str = "idle"
    current_stage: str = "idle"
    current_chapter: int = 0
    target_chapters: int = 0
    chapters_written: int = 0
    consecutive_errors: int = 0
    consecutive_quality_drops: int = 0
    last_error: str = ""
    started_at: float = field(default_factory=time.time)
    paused_at: Optional[float] = None
    tokens_used: int = 0
    max_tokens: int = 0
    last_quality_score: Optional[float] = None
    last_output: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "taskId": self.task_id,
            "novelId": self.novel_id,
            "status": self.status,
            "currentStage": self.current_stage,
            "currentChapter": self.current_chapter,
            "targetChapters": self.target_chapters,
            "chaptersWritten": self.chapters_written,
            "consecutiveErrors": self.consecutive_errors,
            "consecutiveQualityDrops": self.consecutive_quality_drops,
            "lastError": self.last_error,
            "tokensUsed": self.tokens_used,
            "maxTokens": self.max_tokens,
            "lastQualityScore": self.last_quality_score,
        }


@dataclass(frozen=True)
class StreamingEvent:
    """流式推送事件"""
    event_type: str  # stage_change | progress | chunk | log | error | done
    task_id: str
    novel_id: str
    data: Dict[str, Any] = field(default_factory=dict)
    timestamp: float = field(default_factory=time.time)

    def to_sse(self) -> str:
        import json
        return f"event: {self.event_type}\ndata: {json.dumps(self.to_dict(), ensure_ascii=False)}\n\n"

    def to_dict(self) -> Dict[str, Any]:
        return {
            "type": self.event_type,
            "taskId": self.task_id,
            "novelId": self.novel_id,
            "data": self.data,
            "timestamp": int(self.timestamp * 1000),
        }


# ============================================================================
# Checkpoint & AI Trace 值对象（对标 pipeline-persistence.service.ts）
# ============================================================================

@dataclass(frozen=True)
class RetentionPolicy:
    """保留策略"""
    max_count: int
    permanent: bool
    max_hours: int  # 0 = 不限制


# 默认保留策略
RETENTION_POLICIES: Dict[CheckpointType, RetentionPolicy] = {
    CheckpointType.CHAPTER:   RetentionPolicy(max_count=50, permanent=False, max_hours=0),
    CheckpointType.ACT:       RetentionPolicy(max_count=0,  permanent=True,  max_hours=0),
    CheckpointType.MILESTONE: RetentionPolicy(max_count=0,  permanent=True,  max_hours=0),
    CheckpointType.MANUAL:    RetentionPolicy(max_count=20, permanent=False, max_hours=720),
}


@dataclass
class Checkpoint:
    """检查点"""
    checkpoint_id: str
    story_id: str
    parent_id: Optional[str]
    trigger_type: CheckpointType
    trigger_reason: str
    chapter_number: int
    story_state: Dict[str, Any] = field(default_factory=dict)
    character_masks: Dict[str, Any] = field(default_factory=dict)
    emotion_ledger: Dict[str, Any] = field(default_factory=dict)
    active_foreshadows: List[Dict[str, str]] = field(default_factory=list)
    outline: str = ""
    recent_chapters_summary: str = ""
    created_at: float = field(default_factory=time.time)
    is_deleted: bool = False


@dataclass
class CheckpointHead:
    """检查点 HEAD 指针"""
    story_id: str
    current_checkpoint_id: str
    updated_at: float = field(default_factory=time.time)


@dataclass
class AITraceSpan:
    """AI 调用追踪 Span"""
    span_id: str
    parent_span_id: Optional[str]
    novel_id: str
    chapter_number: int
    phase: str            # 管线阶段
    stage: str            # 具体步骤
    stage_label: str      # 步骤标签
    contract_key: str     # 合约标识
    variables_preview: str
    variables_full: str
    prompt_preview: str
    prompt_full: str
    response_preview: str
    response_full: str
    token_input: int = 0
    token_output: int = 0
    latency_ms: float = 0.0
    created_at: float = field(default_factory=time.time)


@dataclass
class AITraceArtifact:
    """AI 产物"""
    artifact_id: str
    span_id: str
    kind: str  # chapter_content | outline | analysis | review
    content_preview: str
    content_text: str
    created_at: float = field(default_factory=time.time)


@dataclass
class PipelineWaveState:
    """管线波次状态"""
    novel_id: str
    chapter_number: int
    current_wave: int = 0
    total_waves: int = 10
    step_statuses: Dict[str, str] = field(default_factory=dict)  # step_name -> pending|running|completed|failed
    last_error: str = ""
    started_at: float = field(default_factory=time.time)
    updated_at: Optional[float] = None


# ============================================================================
# 引擎值对象（对标三大引擎接口）
# ============================================================================

@dataclass(frozen=True)
class Memory:
    """角色记忆"""
    chapter_number: int
    summary: str
    importance: int = 5
    memory_type: str = "event"  # event | revelation | relationship | growth


@dataclass(frozen=True)
class RelationshipContext:
    """关系上下文"""
    target_name: str
    relation_type: str
    description: str = ""
    recent_interactions: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class CharacterContext:
    """角色上下文"""
    character_id: str
    name: str
    current_state: str = "active"
    key_memories: List[Memory] = field(default_factory=list)
    relationships: List[RelationshipContext] = field(default_factory=list)
    recent_actions: List[str] = field(default_factory=list)
    personality: str = ""


@dataclass(frozen=True)
class NovelContext:
    """小说上下文"""
    genre: str
    style_guide: str
    current_chapter: int
    plot_summary: str
    active_foreshadows: List[Dict[str, str]] = field(default_factory=list)
    characters: List[CharacterContext] = field(default_factory=list)


@dataclass(frozen=True)
class CharacterStateChange:
    """角色状态变化"""
    character_id: str
    character_name: str
    before_state: str
    after_state: str
    change_type: ChangeType = ChangeType.NONE


@dataclass(frozen=True)
class RelationshipChange:
    """关系变化"""
    character_id: str
    target_character_id: str
    before_relation: str
    after_relation: str
    change_description: str


@dataclass(frozen=True)
class WorldSettingChange:
    """世界观设定变化"""
    setting_id: str
    setting_name: str
    before_description: str
    after_description: str
    change_description: str


@dataclass(frozen=True)
class TimelineAdvance:
    """时间线推进"""
    previous_timeline: str
    current_timeline: str
    time_jump: str
    chapter_number: int


@dataclass(frozen=True)
class GovernanceRule:
    """治理规则"""
    name: str
    description: str = ""


@dataclass(frozen=True)
class RuleCheckResult:
    """规则检查结果"""
    rule_name: str
    passed: bool
    score: float
    issues: List[str] = field(default_factory=list)


@dataclass(frozen=True)
class ContractResult:
    """契约检查综合结果"""
    passed: bool
    overall_score: float
    rule_results: List[RuleCheckResult] = field(default_factory=list)
    violation_count: int = 0
    critical_violations: List[str] = field(default_factory=list)
