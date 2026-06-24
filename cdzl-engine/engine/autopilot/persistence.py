"""
PipelinePersistence — 管线持久化服务

对标 cdzl-plotpilot/src/modules/autopilot/pipeline-persistence.service.ts (457行)
增强 cdzl-engine/infrastructure/persistence/checkpoint_store.py

功能：
 1. Checkpoint 管理 — Git 式分支快照，支持回滚
 2. AI Trace 记录 — 记录每次 LLM 调用的完整链路
 3. 管线波次状态持久化
 4. 保留策略 — CHAPTER/ACT/MILESTONE/MANUAL 四级
"""

from __future__ import annotations

import json
import logging
import os
import time
import uuid
from typing import Any, Dict, List, Optional

from ...domain.value_objects import (
    Checkpoint,
    CheckpointHead,
    CheckpointType,
    AITraceSpan,
    AITraceArtifact,
    PipelineWaveState,
    RetentionPolicy,
    RETENTION_POLICIES,
)

logger = logging.getLogger(__name__)


class PipelinePersistence:
    """
    管线持久化服务

    内存存储 + 可选 JSON 文件持久化。
    """

    def __init__(self, storage_dir: Optional[str] = None):
        # 内存存储
        self._checkpoints: Dict[str, Checkpoint] = {}
        self._heads: Dict[str, CheckpointHead] = {}
        self._traces: List[AITraceSpan] = []
        self._artifacts: List[AITraceArtifact] = []
        self._wave_states: Dict[str, PipelineWaveState] = {}

        # 文件持久化
        self._storage_dir = storage_dir
        if storage_dir:
            os.makedirs(storage_dir, exist_ok=True)
            self._load_from_disk()

    # ========================================================================
    # Checkpoint 管理
    # ========================================================================

    def create_checkpoint(
        self,
        story_id: str,
        trigger_type: CheckpointType,
        trigger_reason: str,
        chapter_number: int,
        story_state: Dict[str, Any],
        character_masks: Optional[Dict[str, Any]] = None,
        emotion_ledger: Optional[Dict[str, Any]] = None,
        active_foreshadows: Optional[List[Dict[str, str]]] = None,
        outline: str = "",
        recent_chapters_summary: str = "",
    ) -> Checkpoint:
        """创建检查点"""
        head = self.get_head(story_id)
        parent_id = head.current_checkpoint_id if head else None

        cp = Checkpoint(
            checkpoint_id=self._generate_id("cp"),
            story_id=story_id,
            parent_id=parent_id,
            trigger_type=trigger_type,
            trigger_reason=trigger_reason,
            chapter_number=chapter_number,
            story_state=story_state,
            character_masks=character_masks or {},
            emotion_ledger=emotion_ledger or {},
            active_foreshadows=active_foreshadows or [],
            outline=outline,
            recent_chapters_summary=recent_chapters_summary,
        )

        self._checkpoints[cp.checkpoint_id] = cp

        # 更新 HEAD
        self._heads[story_id] = CheckpointHead(
            story_id=story_id,
            current_checkpoint_id=cp.checkpoint_id,
        )

        # 执行保留策略
        self._enforce_retention(story_id, trigger_type)

        logger.info(
            f"Checkpoint {cp.checkpoint_id}: {trigger_type.value} @ chapter {chapter_number}"
        )

        self._save_to_disk()
        return cp

    def get_head(self, story_id: str) -> Optional[CheckpointHead]:
        """获取当前 HEAD"""
        return self._heads.get(story_id)

    def get_checkpoint(self, checkpoint_id: str) -> Optional[Checkpoint]:
        """获取检查点"""
        return self._checkpoints.get(checkpoint_id)

    def list_checkpoints(
        self, story_id: str, checkpoint_type: Optional[CheckpointType] = None
    ) -> List[Checkpoint]:
        """列出所有检查点"""
        checkpoints = [
            cp for cp in self._checkpoints.values()
            if cp.story_id == story_id and not cp.is_deleted
        ]
        if checkpoint_type:
            checkpoints = [cp for cp in checkpoints if cp.trigger_type == checkpoint_type]
        return sorted(checkpoints, key=lambda cp: cp.created_at, reverse=True)

    def rollback(self, checkpoint_id: str) -> Optional[Checkpoint]:
        """回滚到指定检查点"""
        cp = self._checkpoints.get(checkpoint_id)
        if not cp or cp.is_deleted:
            logger.warning(f"Cannot rollback: checkpoint {checkpoint_id} not found or deleted")
            return None

        self._heads[cp.story_id] = CheckpointHead(
            story_id=cp.story_id,
            current_checkpoint_id=checkpoint_id,
        )

        logger.info(
            f"Rolled back story {cp.story_id} to checkpoint {checkpoint_id} "
            f"(chapter {cp.chapter_number})"
        )

        self._save_to_disk()
        return cp

    def get_children(self, checkpoint_id: str) -> List[Checkpoint]:
        """获取子检查点（分支探索）"""
        return sorted(
            [cp for cp in self._checkpoints.values()
             if cp.parent_id == checkpoint_id and not cp.is_deleted],
            key=lambda cp: cp.created_at,
        )

    def soft_delete(self, checkpoint_id: str) -> bool:
        """软删除检查点"""
        cp = self._checkpoints.get(checkpoint_id)
        if not cp:
            return False
        cp.is_deleted = True
        self._save_to_disk()
        return True

    def _enforce_retention(self, story_id: str, trigger_type: CheckpointType):
        """执行保留策略"""
        policy = RETENTION_POLICIES.get(trigger_type)
        if not policy or policy.permanent:
            return

        checkpoints = self.list_checkpoints(story_id, trigger_type)
        active = [cp for cp in checkpoints if not cp.is_deleted]

        # 超量删除
        if policy.max_count > 0 and len(active) > policy.max_count:
            to_delete = active[policy.max_count:]
            for cp in to_delete:
                self.soft_delete(cp.checkpoint_id)
            logger.info(
                f"Retention: deleted {len(to_delete)} {trigger_type.value} "
                f"checkpoints for story {story_id}"
            )

        # 超时删除
        if policy.max_hours > 0:
            now = time.time()
            for cp in active:
                if now - cp.created_at > policy.max_hours * 3600:
                    self.soft_delete(cp.checkpoint_id)

    # ========================================================================
    # AI Trace 记录
    # ========================================================================

    def record_ai_span(
        self,
        span_id: str = "",
        novel_id: str = "",
        chapter_number: int = 0,
        phase: str = "",
        stage: str = "",
        stage_label: str = "",
        contract_key: str = "",
        prompt_full: str = "",
        response_full: str = "",
        token_input: int = 0,
        token_output: int = 0,
        latency_ms: float = 0.0,
        parent_span_id: Optional[str] = None,
        variables_full: str = "",
    ) -> AITraceSpan:
        """记录 AI 调用 Span"""
        span = AITraceSpan(
            span_id=span_id or self._generate_id("span"),
            parent_span_id=parent_span_id,
            novel_id=novel_id,
            chapter_number=chapter_number,
            phase=phase,
            stage=stage,
            stage_label=stage_label,
            contract_key=contract_key,
            variables_preview=variables_full[:500] if variables_full else "",
            variables_full=variables_full,
            prompt_preview=prompt_full[:500],
            prompt_full=prompt_full,
            response_preview=response_full[:500],
            response_full=response_full,
            token_input=token_input,
            token_output=token_output,
            latency_ms=latency_ms,
        )
        self._traces.append(span)
        return span

    def record_ai_artifact(
        self,
        span_id: str,
        kind: str,
        content_text: str,
    ) -> AITraceArtifact:
        """记录 AI 产物"""
        artifact = AITraceArtifact(
            artifact_id=self._generate_id("art"),
            span_id=span_id,
            kind=kind,
            content_preview=content_text[:500],
            content_text=content_text,
        )
        self._artifacts.append(artifact)
        return artifact

    def get_ai_timeline(
        self, novel_id: str, chapter_number: Optional[int] = None
    ) -> List[AITraceSpan]:
        """查询 AI 调用时间线"""
        spans = [s for s in self._traces if s.novel_id == novel_id]
        if chapter_number is not None:
            spans = [s for s in spans if s.chapter_number == chapter_number]
        return sorted(spans, key=lambda s: s.created_at)

    def list_spans_by_stage(self, novel_id: str, stage: str) -> List[AITraceSpan]:
        """按阶段列出 Spans"""
        return sorted(
            [s for s in self._traces if s.novel_id == novel_id and s.stage == stage],
            key=lambda s: s.created_at,
        )

    def list_ai_stages(self, novel_id: str) -> List[str]:
        """列出所有 AI 阶段"""
        return list(set(s.stage for s in self._traces if s.novel_id == novel_id))

    def get_artifacts_by_span(self, span_id: str) -> List[AITraceArtifact]:
        """获取 Span 的产物"""
        return sorted(
            [a for a in self._artifacts if a.span_id == span_id],
            key=lambda a: a.created_at,
        )

    # ========================================================================
    # 管线波次状态
    # ========================================================================

    def get_wave_state(self, novel_id: str, chapter_number: int) -> PipelineWaveState:
        """获取或初始化波次状态"""
        key = f"{novel_id}_{chapter_number}"
        state = self._wave_states.get(key)

        if not state:
            state = PipelineWaveState(
                novel_id=novel_id,
                chapter_number=chapter_number,
            )
            self._wave_states[key] = state

        return state

    def update_wave_state(
        self,
        novel_id: str,
        chapter_number: int,
        current_wave: Optional[int] = None,
        last_error: Optional[str] = None,
        step_status: Optional[tuple] = None,  # (step_name, status)
    ) -> PipelineWaveState:
        """更新波次状态"""
        state = self.get_wave_state(novel_id, chapter_number)

        if current_wave is not None:
            state.current_wave = current_wave
        if last_error is not None:
            state.last_error = last_error
        if step_status:
            state.step_statuses[step_status[0]] = step_status[1]

        state.updated_at = time.time()
        self._wave_states[f"{novel_id}_{chapter_number}"] = state
        return state

    def clear_wave_state(self, novel_id: str, chapter_number: int):
        """清除波次状态"""
        self._wave_states.pop(f"{novel_id}_{chapter_number}", None)

    def get_wave_progress(self, novel_id: str, chapter_number: int) -> float:
        """获取管线进度 (0.0 ~ 1.0)"""
        state = self.get_wave_state(novel_id, chapter_number)
        completed = sum(
            1 for s in state.step_statuses.values() if s == "completed"
        )
        return completed / state.total_waves if state.total_waves > 0 else 0.0

    # ========================================================================
    # 统计
    # ========================================================================

    def get_token_stats(self, novel_id: str) -> Dict[str, Any]:
        """获取 Token 统计"""
        spans = [s for s in self._traces if s.novel_id == novel_id]
        return {
            "totalInput": sum(s.token_input for s in spans),
            "totalOutput": sum(s.token_output for s in spans),
            "spanCount": len(spans),
        }

    def get_average_latency(self, novel_id: str) -> float:
        """获取平均延迟"""
        spans = [s for s in self._traces if s.novel_id == novel_id]
        if not spans:
            return 0.0
        return sum(s.latency_ms for s in spans) / len(spans)

    # ========================================================================
    # 持久化
    # ========================================================================

    def _save_to_disk(self):
        """保存到磁盘"""
        if not self._storage_dir:
            return
        try:
            data = {
                "checkpoints": {
                    k: self._checkpoint_to_dict(v)
                    for k, v in self._checkpoints.items()
                },
                "heads": {
                    k: {
                        "storyId": v.story_id,
                        "currentCheckpointId": v.current_checkpoint_id,
                        "updatedAt": v.updated_at,
                    }
                    for k, v in self._heads.items()
                },
                "traces": [self._trace_to_dict(t) for t in self._traces[-1000:]],  # 只保留最近1000条
                "artifacts": [self._artifact_to_dict(a) for a in self._artifacts[-1000:]],
            }
            filepath = os.path.join(self._storage_dir, "pipeline_state.json")
            with open(filepath, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, indent=2)
        except Exception as e:
            logger.warning(f"Failed to save persistence state: {e}")

    def _load_from_disk(self):
        """从磁盘加载"""
        if not self._storage_dir:
            return
        filepath = os.path.join(self._storage_dir, "pipeline_state.json")
        if not os.path.exists(filepath):
            return
        try:
            with open(filepath, "r", encoding="utf-8") as f:
                data = json.load(f)
            # 加载检查点
            for k, v in data.get("checkpoints", {}).items():
                self._checkpoints[k] = Checkpoint(
                    checkpoint_id=v["checkpointId"],
                    story_id=v["storyId"],
                    parent_id=v.get("parentId"),
                    trigger_type=CheckpointType(v.get("triggerType", "MANUAL")),
                    trigger_reason=v.get("triggerReason", ""),
                    chapter_number=v.get("chapterNumber", 0),
                    story_state=v.get("storyState", {}),
                    character_masks=v.get("characterMasks", {}),
                    emotion_ledger=v.get("emotionLedger", {}),
                    active_foreshadows=v.get("activeForeshadows", []),
                    outline=v.get("outline", ""),
                    recent_chapters_summary=v.get("recentChaptersSummary", ""),
                    created_at=v.get("createdAt", time.time()),
                    is_deleted=v.get("isDeleted", False),
                )
            logger.info(f"Loaded {len(data.get('checkpoints', {}))} checkpoints from disk")
        except Exception as e:
            logger.warning(f"Failed to load persistence state: {e}")

    def _checkpoint_to_dict(self, cp: Checkpoint) -> Dict[str, Any]:
        return {
            "checkpointId": cp.checkpoint_id,
            "storyId": cp.story_id,
            "parentId": cp.parent_id,
            "triggerType": cp.trigger_type.value,
            "triggerReason": cp.trigger_reason,
            "chapterNumber": cp.chapter_number,
            "storyState": cp.story_state,
            "characterMasks": cp.character_masks,
            "emotionLedger": cp.emotion_ledger,
            "activeForeshadows": cp.active_foreshadows,
            "outline": cp.outline,
            "recentChaptersSummary": cp.recent_chapters_summary,
            "createdAt": cp.created_at,
            "isDeleted": cp.is_deleted,
        }

    def _trace_to_dict(self, t: AITraceSpan) -> Dict[str, Any]:
        return {
            "spanId": t.span_id,
            "parentSpanId": t.parent_span_id,
            "novelId": t.novel_id,
            "chapterNumber": t.chapter_number,
            "phase": t.phase,
            "stage": t.stage,
            "stageLabel": t.stage_label,
            "contractKey": t.contract_key,
            "tokenInput": t.token_input,
            "tokenOutput": t.token_output,
            "latencyMs": t.latency_ms,
            "createdAt": t.created_at,
        }

    def _artifact_to_dict(self, a: AITraceArtifact) -> Dict[str, Any]:
        return {
            "artifactId": a.artifact_id,
            "spanId": a.span_id,
            "kind": a.kind,
            "contentPreview": a.content_preview,
            "createdAt": a.created_at,
        }

    def _generate_id(self, prefix: str) -> str:
        """生成唯一 ID"""
        timestamp = int(time.time() * 1000)
        return f"{prefix}_{timestamp}_{uuid.uuid4().hex[:8]}"


# 全局单例
pipeline_persistence = PipelinePersistence()
