"""
Application 层核心接口 — 引擎协议定义

定义所有引擎组件的抽象接口，解耦实现与调用方。
对标 PlotPilot-4.6.0 的 engine/application/ 层。
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from typing import Any, AsyncIterator, Dict, List, Optional, Protocol, runtime_checkable

# 延迟导入以避免循环依赖（仅在类型注解时使用）
from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from ..domain.value_objects import (
        AutopilotConfig,
        AutopilotState,
        StreamingEvent,
        Checkpoint,
        CheckpointHead,
        CheckpointType,
        AITraceSpan,
        AITraceArtifact,
        PipelineWaveState,
        Memory,
        CharacterContext,
        NovelContext,
        RelationshipContext,
        CharacterStateChange,
        RelationshipChange,
        WorldSettingChange,
        TimelineAdvance,
        ContractResult,
        PipelineContext,
        PipelineResult,
    )


# ============================================================================
# 引擎编排器接口
# ============================================================================

class IEngineOrchestrator(ABC):
    """
    引擎编排器 — 统一管理三大引擎和写作管线的顶层协调器。

    对标 PlotPilot-4.6.0 中由 AutopilotService 承担的编排职责。
    """

    @abstractmethod
    async def generate_chapter(
        self, novel_id: str, chapter_number: int, config: Optional[Dict[str, Any]] = None
    ) -> "PipelineResult":
        """单章生成：执行完整的十步管线"""
        ...

    @abstractmethod
    async def autopilot_start(
        self, novel_id: str, config: "AutopilotConfig"
    ) -> "AutopilotState":
        """启动全自动写作"""
        ...

    @abstractmethod
    async def autopilot_pause(self, task_id: str) -> "AutopilotState":
        """暂停全自动写作"""
        ...

    @abstractmethod
    async def autopilot_resume(self, task_id: str) -> "AutopilotState":
        """恢复全自动写作"""
        ...

    @abstractmethod
    async def autopilot_stop(self, task_id: str) -> "AutopilotState":
        """停止全自动写作"""
        ...

    @abstractmethod
    async def autopilot_status(self, task_id: str) -> "AutopilotState":
        """查询自动写作状态"""
        ...

    @abstractmethod
    def subscribe_stream(self, task_id: str) -> AsyncIterator["StreamingEvent"]:
        """订阅流式事件"""
        ...


# ============================================================================
# 章后管线接口
# ============================================================================

class IPostChapterPipeline(ABC):
    """
    章后统一管线 — 章节完成后执行的结构化后处理。

    8 个步骤（对标 PostChapterPipelineService）：
    1. narrativeSync    — LLM 分析：摘要/事件/三元组/伏笔/因果边/角色突变/张力
    2. saveSummary      — 保存章节摘要
    3. saveTriples      — 保存知识三元组
    4. processForeshadows — 伏笔埋设与自动闭合
    5. updateStorylines — 更新故事线进度
    6. updateCharacters — 更新角色状态
    7. saveCausalEdges  — 保存因果边
    8. bridgeContext    — 桥接上下文
    """

    @abstractmethod
    async def execute(self, chapter_data: Dict[str, Any], novel_data: Dict[str, Any]) -> Dict[str, Any]:
        """执行完整的章后管线"""
        ...


# ============================================================================
# 引擎接口
# ============================================================================

class IMemoryEngine(ABC):
    """
    记忆引擎 — 角色记忆与上下文编译。

    对标 MemoryEngineService：
    - 编译角色上下文（用于 LLM prompt 注入）
    - 提取角色关键记忆
    - 编译关系图谱
    """

    @abstractmethod
    async def compile_character_context(
        self, character_id: str, novel_id: str, character_data: Optional[Dict[str, Any]] = None
    ) -> "CharacterContext":
        """为角色编译上下文记忆"""
        ...

    @abstractmethod
    async def compile_all_contexts(
        self, novel_id: str,
        characters: Optional[List[Dict[str, Any]]] = None,
        chapter_summaries: Optional[List[Dict[str, Any]]] = None,
        active_foreshadows: Optional[List[Dict[str, Any]]] = None,
    ) -> "NovelContext":
        """编译全角色上下文"""
        ...

    @abstractmethod
    async def extract_key_memories(
        self, character_id: str, novel_id: str,
        chapter_summaries: Optional[List[Dict[str, Any]]] = None,
        character_name: str = "",
    ) -> List["Memory"]:
        """提取角色关键记忆"""
        ...

    @abstractmethod
    async def compile_relationship_context(
        self, character_id: str, novel_id: str,
        relations: Optional[List[Dict[str, Any]]] = None,
        characters: Optional[List[Dict[str, Any]]] = None,
    ) -> List["RelationshipContext"]:
        """编译角色关系图谱上下文"""
        ...


class IEvolutionEngine(ABC):
    """
    演化引擎 — 角色状态、关系、世界观的时间演化追踪。

    对标 EvolutionEngineService：
    - 角色状态演化
    - 关系演化
    - 世界观设定演化
    - 时间线推进
    """

    @abstractmethod
    async def evolve_character_states(
        self, novel_id: str, chapter_content: str, chapter_number: int,
        characters: Optional[List[Dict[str, Any]]] = None,
    ) -> List["CharacterStateChange"]:
        """角色状态演化"""
        ...

    @abstractmethod
    async def evolve_relationships(
        self, novel_id: str, chapter_content: str, chapter_number: int,
        relations: Optional[List[Dict[str, Any]]] = None,
        characters: Optional[List[Dict[str, Any]]] = None,
    ) -> List["RelationshipChange"]:
        """关系演化"""
        ...

    @abstractmethod
    async def evolve_world_settings(
        self, novel_id: str, chapter_content: str, chapter_number: int,
        settings: Optional[List[Dict[str, Any]]] = None,
    ) -> List["WorldSettingChange"]:
        """世界观设定演化"""
        ...

    @abstractmethod
    async def advance_timeline(
        self, novel_id: str, chapter_number: int, chapter_title: str = "",
        previous_timeline: str = "",
    ) -> "TimelineAdvance":
        """时间线推进"""
        ...


class IGovernanceEngine(ABC):
    """
    治理引擎 — 质量护栏与契约检查。

    对标 GovernanceEngineService：
    - 7 维度加权质量护栏
    - 契约强制执行
    - 本地启发式降级检查
    """

    @abstractmethod
    async def enforce_contract(
        self, chapter_content: str, chapter_number: int = 0,
        novel_context: Optional[Dict[str, Any]] = None,
    ) -> "ContractResult":
        """执行全部契约检查"""
        ...

    @abstractmethod
    async def check_guardrails(
        self, chapter_content: str, chapter_number: int = 0,
    ) -> "ContractResult":
        """运行 7 个质量护栏检查"""
        ...


# ============================================================================
# 持久化接口
# ============================================================================

class IPipelinePersistence(ABC):
    """
    管线持久化 — Checkpoint 管理 + AI Trace 记录。

    对标 PipelinePersistenceService + checkpoint_store.py + trace_store.py
    """

    @abstractmethod
    def create_checkpoint(
        self,
        story_id: str,
        trigger_type: "CheckpointType",
        trigger_reason: str,
        chapter_number: int,
        story_state: Dict[str, Any],
        character_masks: Optional[Dict[str, Any]] = None,
        emotion_ledger: Optional[Dict[str, Any]] = None,
        active_foreshadows: Optional[List[Dict[str, str]]] = None,
        outline: str = "",
        recent_chapters_summary: str = "",
    ) -> "Checkpoint":
        """创建检查点"""
        ...

    @abstractmethod
    def get_head(self, story_id: str) -> Optional["CheckpointHead"]:
        """获取当前 HEAD"""
        ...

    @abstractmethod
    def get_checkpoint(self, checkpoint_id: str) -> Optional["Checkpoint"]:
        """获取检查点"""
        ...

    @abstractmethod
    def list_checkpoints(
        self, story_id: str, checkpoint_type: Optional["CheckpointType"] = None
    ) -> List["Checkpoint"]:
        """列出所有检查点"""
        ...

    @abstractmethod
    def rollback(self, checkpoint_id: str) -> Optional["Checkpoint"]:
        """回滚到指定检查点"""
        ...

    @abstractmethod
    def record_ai_span(
        self,
        span_id: str,
        novel_id: str,
        chapter_number: int,
        phase: str,
        stage: str,
        stage_label: str,
        contract_key: str,
        prompt_full: str,
        response_full: str,
        token_input: int = 0,
        token_output: int = 0,
        latency_ms: float = 0.0,
        parent_span_id: Optional[str] = None,
    ) -> "AITraceSpan":
        """记录 AI 调用 Span"""
        ...

    @abstractmethod
    def get_ai_timeline(
        self, novel_id: str, chapter_number: Optional[int] = None
    ) -> List["AITraceSpan"]:
        """查询 AI 调用时间线"""
        ...

    @abstractmethod
    def get_wave_state(
        self, novel_id: str, chapter_number: int
    ) -> "PipelineWaveState":
        """获取波次状态"""
        ...

    @abstractmethod
    def get_token_stats(
        self, novel_id: str
    ) -> Dict[str, Any]:
        """获取 Token 统计"""
        ...
