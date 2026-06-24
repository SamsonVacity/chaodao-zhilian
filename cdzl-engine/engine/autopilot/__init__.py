"""
Autopilot 模块 — 全自动写作状态机 + 章后管线 + 持久化
"""

from .state_machine import AutopilotStateMachine, autopilot
from .post_chapter import PostChapterPipeline
from .persistence import PipelinePersistence, pipeline_persistence

__all__ = [
    "AutopilotStateMachine", "autopilot",
    "PostChapterPipeline",
    "PipelinePersistence", "pipeline_persistence",
]
