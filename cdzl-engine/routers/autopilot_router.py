"""
Autopilot API 路由 — 全自动写作 + 章后管线 + 持久化

提供 REST API：
- POST /api/v1/engine/autopilot/start     启动全自动写作
- POST /api/v1/engine/autopilot/pause     暂停
- POST /api/v1/engine/autopilot/resume    恢复
- POST /api/v1/engine/autopilot/stop      停止
- GET  /api/v1/engine/autopilot/status/{task_id}  查询状态
- GET  /api/v1/engine/autopilot/stream/{task_id}  SSE 流式订阅

- POST /api/v1/engine/post-pipeline/execute  章后管线执行
- POST /api/v1/engine/post-pipeline/review   独立审阅闸门
- POST /api/v1/engine/post-pipeline/continue 继续闸门

- GET  /api/v1/engine/checkpoints/{story_id} 列出检查点
- POST /api/v1/engine/checkpoints/{story_id} 创建检查点
- POST /api/v1/engine/checkpoints/{story_id}/rollback/{checkpoint_id} 回滚
- GET  /api/v1/engine/traces/{novel_id}      AI Trace 时间线
- GET  /api/v1/engine/wave-state/{novel_id}/{chapter_number} 波次状态

- POST /api/v1/engine/memory/compile          编译记忆上下文
- POST /api/v1/engine/memory/extract          提取关键记忆

- POST /api/v1/engine/evolution/characters    角色状态演化
- POST /api/v1/engine/evolution/relationships 关系演化
- POST /api/v1/engine/evolution/world-settings 世界观演化
- POST /api/v1/engine/evolution/timeline      时间线推进

- POST /api/v1/engine/governance/enforce      执行契约检查
- POST /api/v1/engine/governance/guardrails   运行质量护栏
"""

import asyncio
import json
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/engine", tags=["Autopilot & Engines"])

# ============================================================================
# Pydantic 请求/响应模型
# ============================================================================


class AutopilotStartRequest(BaseModel):
    novel_id: str = Field(..., description="小说 ID")
    target_chapters: int = Field(..., ge=1, le=500, description="目标章节数")
    style_guide: str = Field("", description="风格指南")
    outline_id: str = Field("", description="大纲 ID")
    max_tokens_per_chapter: int = Field(6000, ge=500, description="每章最大 Token")
    temperature: float = Field(0.7, ge=0.0, le=2.0, description="LLM 温度")
    enable_review: bool = Field(True, description="启用审阅")
    enable_post_pipeline: bool = Field(True, description="启用章后管线")
    stop_on_quality_drop: bool = Field(False, description="质量下降时停止")
    max_total_tokens: int = Field(0, description="最大总 Token 预算（0=不限）")


class ReviewRequest(BaseModel):
    chapter_content: str = Field(..., description="章节内容")
    chapter_number: int = Field(1, ge=1)


class ContinueGateRequest(BaseModel):
    novel_id: str
    chapter_count: int = 0
    target_chapters: int = 0
    last_chapter_status: str = "completed"
    tension_trend: str = "stable"
    consecutive_errors: int = 0


class CheckpointCreateRequest(BaseModel):
    story_id: str
    trigger_type: str = "MANUAL"  # CHAPTER | ACT | MILESTONE | MANUAL
    trigger_reason: str = ""
    chapter_number: int = 0
    story_state: Dict[str, Any] = Field(default_factory=dict)
    character_masks: Optional[Dict[str, Any]] = None
    emotion_ledger: Optional[Dict[str, Any]] = None
    active_foreshadows: Optional[List[Dict[str, str]]] = None
    outline: str = ""
    recent_chapters_summary: str = ""


class PostPipelineRequest(BaseModel):
    chapter_data: Dict[str, Any]
    novel_data: Dict[str, Any]


class MemoryCompileRequest(BaseModel):
    novel_id: str
    characters: Optional[List[Dict[str, Any]]] = None
    chapter_summaries: Optional[List[Dict[str, Any]]] = None
    active_foreshadows: Optional[List[Dict[str, Any]]] = None
    relations: Optional[List[Dict[str, Any]]] = None


class MemoryExtractRequest(BaseModel):
    character_id: str
    novel_id: str
    character_name: str = ""
    chapter_summaries: Optional[List[Dict[str, Any]]] = None


class EvolutionRequest(BaseModel):
    novel_id: str
    chapter_content: str
    chapter_number: int
    characters: Optional[List[Dict[str, Any]]] = None
    relations: Optional[List[Dict[str, Any]]] = None
    settings: Optional[List[Dict[str, Any]]] = None
    chapter_title: str = ""
    previous_timeline: str = ""


class GovernanceRequest(BaseModel):
    chapter_content: str
    chapter_number: int = 0
    novel_context: Optional[Dict[str, Any]] = None


# ============================================================================
# Autopilot 端点
# ============================================================================


@router.post("/autopilot/start")
async def autopilot_start(req: AutopilotStartRequest):
    """启动全自动写作"""
    from engine.autopilot.state_machine import autopilot
    from domain.value_objects import AutopilotConfig

    config = AutopilotConfig(
        target_chapters=req.target_chapters,
        style_guide=req.style_guide,
        outline_id=req.outline_id,
        max_tokens_per_chapter=req.max_tokens_per_chapter,
        temperature=req.temperature,
        enable_review=req.enable_review,
        enable_post_pipeline=req.enable_post_pipeline,
        stop_on_quality_drop=req.stop_on_quality_drop,
        max_total_tokens=req.max_total_tokens,
    )

    try:
        state = await autopilot.start(req.novel_id, config)
        return {"success": True, "data": state.to_dict()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/autopilot/pause")
async def autopilot_pause(task_id: str = Query(..., description="任务 ID")):
    """暂停全自动写作"""
    from engine.autopilot.state_machine import autopilot
    try:
        state = await autopilot.pause(task_id)
        return {"success": True, "data": state.to_dict()}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Task not found: {task_id}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/autopilot/resume")
async def autopilot_resume(task_id: str = Query(..., description="任务 ID")):
    """恢复全自动写作"""
    from engine.autopilot.state_machine import autopilot
    try:
        state = await autopilot.resume(task_id)
        return {"success": True, "data": state.to_dict()}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Task not found: {task_id}")
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/autopilot/stop")
async def autopilot_stop(task_id: str = Query(..., description="任务 ID")):
    """停止全自动写作"""
    from engine.autopilot.state_machine import autopilot
    try:
        state = await autopilot.stop(task_id)
        return {"success": True, "data": state.to_dict()}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Task not found: {task_id}")
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/autopilot/status/{task_id}")
async def autopilot_status(task_id: str):
    """查询自动写作状态"""
    from engine.autopilot.state_machine import autopilot
    try:
        state = await autopilot.get_status(task_id)
        return {"success": True, "data": state.to_dict()}
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Task not found: {task_id}")


@router.get("/autopilot/stream/{task_id}")
async def autopilot_stream(task_id: str):
    """SSE 流式订阅"""
    from engine.autopilot.state_machine import autopilot

    async def event_generator():
        try:
            async for event in autopilot.subscribe(task_id):
                yield event.to_sse()
        except Exception:
            yield f"event: error\ndata: {json.dumps({'error': 'stream ended'})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ============================================================================
# 章后管线端点
# ============================================================================


@router.post("/post-pipeline/execute")
async def post_pipeline_execute(req: PostPipelineRequest):
    """执行章后管线"""
    from engine.autopilot.post_chapter import PostChapterPipeline
    try:
        pipeline = PostChapterPipeline()
        result = await pipeline.execute(req.chapter_data, req.novel_data)
        return {"success": True, "data": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/post-pipeline/review")
async def post_pipeline_review(req: ReviewRequest):
    """独立审阅闸门"""
    from engine.autopilot.state_machine import autopilot
    try:
        result = await autopilot.review_gate(req.chapter_content, req.chapter_number)
        return {"success": True, "data": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/post-pipeline/continue")
async def post_pipeline_continue(req: ContinueGateRequest):
    """继续闸门"""
    from engine.autopilot.state_machine import autopilot
    try:
        result = await autopilot.continue_gate(
            novel_id=req.novel_id,
            chapter_count=req.chapter_count,
            target_chapters=req.target_chapters,
            last_chapter_status=req.last_chapter_status,
            tension_trend=req.tension_trend,
            consecutive_errors=req.consecutive_errors,
        )
        return {"success": True, "data": result}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# Checkpoint & Trace 端点
# ============================================================================


@router.get("/checkpoints/{story_id}")
async def list_checkpoints(
    story_id: str,
    checkpoint_type: Optional[str] = Query(None, description="检查点类型"),
):
    """列出检查点"""
    from engine.autopilot.persistence import pipeline_persistence
    from domain.value_objects import CheckpointType
    try:
        ct = CheckpointType(checkpoint_type) if checkpoint_type else None
    except ValueError:
        ct = None
    checkpoints = pipeline_persistence.list_checkpoints(story_id, ct)
    return {
        "success": True,
        "data": [
            {
                "checkpointId": cp.checkpoint_id,
                "storyId": cp.story_id,
                "parentId": cp.parent_id,
                "triggerType": cp.trigger_type.value,
                "triggerReason": cp.trigger_reason,
                "chapterNumber": cp.chapter_number,
                "createdAt": cp.created_at,
                "isDeleted": cp.is_deleted,
            }
            for cp in checkpoints
        ],
    }


@router.post("/checkpoints/{story_id}")
async def create_checkpoint(story_id: str, req: CheckpointCreateRequest):
    """创建检查点"""
    from engine.autopilot.persistence import pipeline_persistence
    from domain.value_objects import CheckpointType
    try:
        ct = CheckpointType(req.trigger_type)
    except ValueError:
        ct = CheckpointType.MANUAL
    cp = pipeline_persistence.create_checkpoint(
        story_id=story_id,
        trigger_type=ct,
        trigger_reason=req.trigger_reason,
        chapter_number=req.chapter_number,
        story_state=req.story_state,
        character_masks=req.character_masks,
        emotion_ledger=req.emotion_ledger,
        active_foreshadows=req.active_foreshadows,
        outline=req.outline,
        recent_chapters_summary=req.recent_chapters_summary,
    )
    return {"success": True, "data": {"checkpointId": cp.checkpoint_id}}


@router.post("/checkpoints/{story_id}/rollback/{checkpoint_id}")
async def rollback_checkpoint(story_id: str, checkpoint_id: str):
    """回滚到指定检查点"""
    from engine.autopilot.persistence import pipeline_persistence
    cp = pipeline_persistence.rollback(checkpoint_id)
    if not cp:
        raise HTTPException(status_code=404, detail=f"Checkpoint not found: {checkpoint_id}")
    return {"success": True, "data": {"checkpointId": cp.checkpoint_id}}


@router.get("/traces/{novel_id}")
async def get_ai_traces(
    novel_id: str,
    chapter_number: Optional[int] = Query(None),
):
    """AI Trace 时间线"""
    from engine.autopilot.persistence import pipeline_persistence
    traces = pipeline_persistence.get_ai_timeline(novel_id, chapter_number)
    return {
        "success": True,
        "data": [
            {
                "spanId": t.span_id,
                "parentSpanId": t.parent_span_id,
                "novelId": t.novel_id,
                "chapterNumber": t.chapter_number,
                "phase": t.phase,
                "stage": t.stage,
                "stageLabel": t.stage_label,
                "tokenInput": t.token_input,
                "tokenOutput": t.token_output,
                "latencyMs": t.latency_ms,
                "createdAt": t.created_at,
            }
            for t in traces
        ],
    }


@router.get("/traces/{novel_id}/stats")
async def get_trace_stats(novel_id: str):
    """Token 统计"""
    from engine.autopilot.persistence import pipeline_persistence
    stats = pipeline_persistence.get_token_stats(novel_id)
    avg_latency = pipeline_persistence.get_average_latency(novel_id)
    return {"success": True, "data": {**stats, "averageLatencyMs": avg_latency}}


@router.get("/wave-state/{novel_id}/{chapter_number}")
async def get_wave_state(novel_id: str, chapter_number: int):
    """获取波次状态"""
    from engine.autopilot.persistence import pipeline_persistence
    state = pipeline_persistence.get_wave_state(novel_id, chapter_number)
    progress = pipeline_persistence.get_wave_progress(novel_id, chapter_number)
    return {
        "success": True,
        "data": {
            "novelId": state.novel_id,
            "chapterNumber": state.chapter_number,
            "currentWave": state.current_wave,
            "totalWaves": state.total_waves,
            "stepStatuses": state.step_statuses,
            "progress": progress,
            "startedAt": state.started_at,
        },
    }


# ============================================================================
# Memory Engine 端点
# ============================================================================


@router.post("/memory/compile")
async def memory_compile(req: MemoryCompileRequest):
    """编译全角色记忆上下文"""
    from engine.generation.memory_engine import memory_engine
    try:
        ctx = await memory_engine.compile_all_contexts(
            novel_id=req.novel_id,
            characters=req.characters,
            chapter_summaries=req.chapter_summaries,
            active_foreshadows=req.active_foreshadows,
            relations=req.relations,
        )
        return {
            "success": True,
            "data": {
                "genre": ctx.genre,
                "currentChapter": ctx.current_chapter,
                "plotSummary": ctx.plot_summary,
                "activeForeshadows": ctx.active_foreshadows,
                "characters": [
                    {
                        "characterId": c.character_id,
                        "name": c.name,
                        "currentState": c.current_state,
                        "keyMemories": [
                            {
                                "chapterNumber": m.chapter_number,
                                "summary": m.summary,
                                "importance": m.importance,
                                "type": m.memory_type,
                            }
                            for m in c.key_memories
                        ],
                        "relationships": [
                            {
                                "targetName": r.target_name,
                                "relationType": r.relation_type,
                                "description": r.description,
                            }
                            for r in c.relationships
                        ],
                        "personality": c.personality,
                    }
                    for c in ctx.characters
                ],
            },
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/memory/extract")
async def memory_extract(req: MemoryExtractRequest):
    """提取角色关键记忆"""
    from engine.generation.memory_engine import memory_engine
    try:
        memories = await memory_engine.extract_key_memories(
            character_id=req.character_id,
            novel_id=req.novel_id,
            chapter_summaries=req.chapter_summaries,
            character_name=req.character_name,
        )
        return {
            "success": True,
            "data": [
                {
                    "chapterNumber": m.chapter_number,
                    "summary": m.summary,
                    "importance": m.importance,
                    "type": m.memory_type,
                }
                for m in memories
            ],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# Evolution Engine 端点
# ============================================================================


@router.post("/evolution/characters")
async def evolution_characters(req: EvolutionRequest):
    """角色状态演化"""
    from engine.generation.evolution_engine import evolution_engine
    try:
        changes = await evolution_engine.evolve_character_states(
            novel_id=req.novel_id,
            chapter_content=req.chapter_content,
            chapter_number=req.chapter_number,
            characters=req.characters,
        )
        return {
            "success": True,
            "data": [
                {
                    "characterId": c.character_id,
                    "characterName": c.character_name,
                    "beforeState": c.before_state,
                    "afterState": c.after_state,
                    "changeType": c.change_type.value,
                }
                for c in changes
            ],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/evolution/relationships")
async def evolution_relationships(req: EvolutionRequest):
    """关系演化"""
    from engine.generation.evolution_engine import evolution_engine
    try:
        changes = await evolution_engine.evolve_relationships(
            novel_id=req.novel_id,
            chapter_content=req.chapter_content,
            chapter_number=req.chapter_number,
            relations=req.relations,
            characters=req.characters,
        )
        return {
            "success": True,
            "data": [
                {
                    "characterId": c.character_id,
                    "targetCharacterId": c.target_character_id,
                    "beforeRelation": c.before_relation,
                    "afterRelation": c.after_relation,
                    "changeDescription": c.change_description,
                }
                for c in changes
            ],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/evolution/world-settings")
async def evolution_world_settings(req: EvolutionRequest):
    """世界观设定演化"""
    from engine.generation.evolution_engine import evolution_engine
    try:
        changes = await evolution_engine.evolve_world_settings(
            novel_id=req.novel_id,
            chapter_content=req.chapter_content,
            chapter_number=req.chapter_number,
            settings=req.settings,
        )
        return {
            "success": True,
            "data": [
                {
                    "settingId": c.setting_id,
                    "settingName": c.setting_name,
                    "beforeDescription": c.before_description,
                    "afterDescription": c.after_description,
                    "changeDescription": c.change_description,
                }
                for c in changes
            ],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/evolution/timeline")
async def evolution_timeline(req: EvolutionRequest):
    """时间线推进"""
    from engine.generation.evolution_engine import evolution_engine
    try:
        advance = await evolution_engine.advance_timeline(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_title=req.chapter_title,
            previous_timeline=req.previous_timeline,
        )
        return {
            "success": True,
            "data": {
                "previousTimeline": advance.previous_timeline,
                "currentTimeline": advance.current_timeline,
                "timeJump": advance.time_jump,
                "chapterNumber": advance.chapter_number,
            },
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ============================================================================
# Governance Engine 端点
# ============================================================================


@router.post("/governance/enforce")
async def governance_enforce(req: GovernanceRequest):
    """执行契约检查"""
    from engine.generation.governance_engine import governance_engine
    try:
        result = await governance_engine.enforce_contract(
            chapter_content=req.chapter_content,
            chapter_number=req.chapter_number,
            novel_context=req.novel_context,
        )
        return {
            "success": True,
            "data": {
                "passed": result.passed,
                "overallScore": result.overall_score,
                "violationCount": result.violation_count,
                "criticalViolations": result.critical_violations,
                "ruleResults": [
                    {
                        "ruleName": r.rule_name,
                        "passed": r.passed,
                        "score": r.score,
                        "issues": r.issues,
                    }
                    for r in result.rule_results
                ],
            },
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/governance/guardrails")
async def governance_guardrails(req: GovernanceRequest):
    """运行质量护栏"""
    from engine.generation.governance_engine import governance_engine
    try:
        result = await governance_engine.check_guardrails(
            chapter_content=req.chapter_content,
            chapter_number=req.chapter_number,
        )
        return {
            "success": True,
            "data": {
                "passed": result.passed,
                "overallScore": result.overall_score,
                "violationCount": result.violation_count,
                "criticalViolations": result.critical_violations,
                "ruleResults": [
                    {
                        "ruleName": r.rule_name,
                        "passed": r.passed,
                        "score": r.score,
                        "issues": r.issues,
                    }
                    for r in result.rule_results
                ],
            },
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
