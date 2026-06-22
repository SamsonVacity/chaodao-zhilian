"""
引擎溯源与 AI Trace Debug API
- GET  /api/v1/engine/trace/{novel_id}/traces — 查询引擎操作溯源
- GET  /api/v1/engine/trace/{novel_id}/traces/stats — 溯源统计
- GET  /api/v1/engine/trace/{novel_id}/ai-traces — AI Trace 列表
- GET  /api/v1/engine/trace/{novel_id}/traces/{trace_id}/timeline — AI 调用 timeline
- GET  /api/v1/engine/trace/ai-traces/stages/taxonomy — AI 调用阶段分类常量
- GET  /api/v1/engine/trace/{novel_id}/ai-traces/stages — 该 novel 出现过的 stage 及计数
- GET  /api/v1/engine/trace/{novel_id}/ai-traces/by-stage/{stage} — 按 stage 筛选 AI span
"""
import logging
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, Query

from models.schemas import (
    TraceDTO, TraceListResponse, TraceStatsDTO,
    AiTraceSummaryDTO, AiTraceListResponse,
    AiTraceSpanDTO, AiTraceTimelineResponse,
    AiStageDTO, AiStageListResponse, StageDefDTO, StageTaxonomyResponse,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/trace", tags=["Engine-Trace"])


# ========== 健康检查 ==========

@router.get("/health")
async def health():
    return {"status": "ok", "service": "trace"}


# ========== 旧版引擎溯源 ==========

@router.get("/{novel_id}/traces", response_model=TraceListResponse)
async def list_traces(
    novel_id: str,
    node_type: Optional[str] = Query(None, description="节点类型: DAG/Guardrail/Checkpoint"),
    operation: Optional[str] = Query(None, description="操作: check/save/load/execute"),
    limit: int = Query(100, ge=1, le=500),
):
    """查询旧版引擎操作溯源记录"""
    return TraceListResponse(traces=[], total=0)


@router.get("/{novel_id}/traces/stats", response_model=TraceStatsDTO)
async def trace_stats(novel_id: str):
    """获取旧版引擎溯源统计"""
    return TraceStatsDTO(total_traces=0, avg_duration_ms=0.0)


# ========== AI 调用追踪 ==========

@router.get("/{novel_id}/ai-traces", response_model=AiTraceListResponse)
async def list_ai_traces(novel_id: str, limit: int = Query(100, ge=1, le=500)):
    """查询 AI Trace 列表"""
    return AiTraceListResponse(traces=[], total=0)


@router.get("/{novel_id}/traces/{trace_id}/timeline", response_model=AiTraceTimelineResponse)
async def ai_trace_timeline(novel_id: str, trace_id: str):
    """按 trace_id 查询 AI 调用 timeline"""
    return AiTraceTimelineResponse(trace_id=trace_id, spans=[], total=0)


# ========== Stage 分类 ==========

AI_CALL_STAGES = [
    {"key": "pipeline.chapter.generate", "label": "章节生成", "domain": "pipeline", "semantic": "generate"},
    {"key": "pipeline.chapter.review", "label": "章节审稿", "domain": "pipeline", "semantic": "review"},
    {"key": "governance.check", "label": "治理检查", "domain": "governance", "semantic": "check"},
    {"key": "analyst.foreshadow", "label": "伏笔分析", "domain": "analyst", "semantic": "analyze"},
    {"key": "analyst.voice", "label": "文风分析", "domain": "analyst", "semantic": "analyze"},
    {"key": "character.arc", "label": "角色弧光", "domain": "character", "semantic": "analyze"},
    {"key": "evolution.branch", "label": "分支模拟", "domain": "evolution", "semantic": "simulate"},
    {"key": "context.retrieve", "label": "上下文检索", "domain": "context", "semantic": "retrieve"},
]


@router.get("/ai-traces/stages/taxonomy", response_model=StageTaxonomyResponse)
async def ai_stage_taxonomy():
    """返回所有 AI 调用阶段的分类常量（前后端共享单源）"""
    return StageTaxonomyResponse(stages=[
        StageDefDTO(key=s["key"], label=s["label"], domain=s["domain"], semantic=s["semantic"])
        for s in AI_CALL_STAGES
    ])


@router.get("/{novel_id}/ai-traces/stages", response_model=AiStageListResponse)
async def list_ai_stages(novel_id: str):
    """返回该 novel 出现过的所有 stage 及计数"""
    return AiStageListResponse(stages=[], total=0)


@router.get("/{novel_id}/ai-traces/by-stage/{stage:path}", response_model=AiTraceTimelineResponse)
async def list_ai_spans_by_stage(novel_id: str, stage: str, limit: int = Query(100, ge=1, le=500)):
    """按 stage 筛选 AI 调用 span。支持通配: pipeline.*, pipeline.chapter.*"""
    return AiTraceTimelineResponse(trace_id="", spans=[], total=0)
