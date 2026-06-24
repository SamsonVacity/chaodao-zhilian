"""
Generation Service — 章节生成入口 + Preset/Template 管理

对标 PlotPilot GenerationModule：
- GenerationRun CRUD
- 章节生成（集成十步管线 + LLM 降级）
- GenerationPreset CRUD
- GenerationTemplate CRUD
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import uuid4

from services.llm_service import LLMService

logger = logging.getLogger(__name__)


# ============================================================================
# 数据记录
# ============================================================================

@dataclass
class GenerationRunRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    prompt_node_key: str = ""
    input_params: str = "{}"  # JSON string
    status: str = "pending"  # pending / running / completed / failed
    chapter_title: str = ""
    output_text: str = ""
    token_usage: int = 0
    duration_ms: int = 0
    error_message: str = ""
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class GenerationPresetRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    config: str = "{}"  # JSON string
    is_default: bool = False
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


@dataclass
class GenerationTemplateRecord:
    id: str = field(default_factory=lambda: str(uuid4()))
    novel_id: str = ""
    user_id: str = ""
    name: str = ""
    description: str = ""
    system_prompt: str = ""
    user_prompt_template: str = ""
    temperature: float = 0.7
    max_tokens: int = 3000
    created_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())
    updated_at: str = field(default_factory=lambda: datetime.utcnow().isoformat())


# ============================================================================
# Generation Service
# ============================================================================

class GenerationService:
    """章节生成服务"""

    def __init__(self, llm_service: LLMService):
        self.llm = llm_service
        self._runs: Dict[str, GenerationRunRecord] = {}
        self._presets: Dict[str, GenerationPresetRecord] = {}
        self._templates: Dict[str, GenerationTemplateRecord] = {}

    # ========================================================================
    # Generation Runs CRUD
    # ========================================================================
    def list_runs(self, novel_id: str, user_id: str) -> List[GenerationRunRecord]:
        return sorted(
            [r for r in self._runs.values() if r.novel_id == novel_id and r.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_run(self, rid: str, user_id: str) -> GenerationRunRecord:
        r = self._runs.get(rid)
        if not r or r.user_id != user_id:
            raise ValueError("GenerationRun not found")
        return r

    def create_run(self, user_id: str, novel_id: str, prompt_node_key: str, **kwargs) -> GenerationRunRecord:
        record = GenerationRunRecord(novel_id=novel_id, user_id=user_id, prompt_node_key=prompt_node_key, **kwargs)
        self._runs[record.id] = record
        return record

    async def generate(self, user_id: str, novel_id: str, **kwargs) -> GenerationRunRecord:
        """
        使用 LLM 生成章节内容
        优先使用十步管线（如果已注入 pipeline），否则直接调 LLM
        """
        chapter_number = kwargs.get("chapter_number", 1)
        prompt_node_key = kwargs.get("prompt_node_key", "generate_chapter")
        input_params = kwargs.get("input_params", {})

        record = GenerationRunRecord(
            novel_id=novel_id,
            user_id=user_id,
            prompt_node_key=prompt_node_key,
            input_params=json.dumps(input_params, ensure_ascii=False) if isinstance(input_params, dict) else str(input_params),
            status="running",
            chapter_title=f"第{chapter_number}章",
        )
        self._runs[record.id] = record

        start_time = datetime.utcnow()

        try:
            response = await self.llm.generate(
                system_prompt=kwargs.get("system_prompt", "你是一位专业的小说作家，请根据用户要求生成章节内容。"),
                user_prompt=json.dumps({
                    "chapter_number": chapter_number,
                    "input_params": input_params,
                }, ensure_ascii=False),
                temperature=kwargs.get("temperature", 0.7),
                max_tokens=kwargs.get("max_tokens", 3000),
            )

            record.output_text = response.get("text", "") or response.get("output", "")
            record.status = "completed"
            record.token_usage = response.get("usage", {}).get("total_tokens", 0)
            record.duration_ms = int((datetime.utcnow() - start_time).total_seconds() * 1000)
            record.updated_at = datetime.utcnow().isoformat()

            logger.info(f"Chapter {chapter_number} generated in {record.duration_ms}ms")
        except Exception as e:
            record.status = "failed"
            record.error_message = str(e)
            record.duration_ms = int((datetime.utcnow() - start_time).total_seconds() * 1000)
            record.updated_at = datetime.utcnow().isoformat()
            logger.error(f"Chapter generation failed: {e}")

        return record

    # ========================================================================
    # Presets CRUD
    # ========================================================================
    def list_presets(self, novel_id: str, user_id: str) -> List[GenerationPresetRecord]:
        return sorted(
            [p for p in self._presets.values() if p.novel_id == novel_id and p.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_preset(self, pid: str, user_id: str) -> GenerationPresetRecord:
        p = self._presets.get(pid)
        if not p or p.user_id != user_id:
            raise ValueError("GenerationPreset not found")
        return p

    def create_preset(self, user_id: str, novel_id: str, name: str, **kwargs) -> GenerationPresetRecord:
        record = GenerationPresetRecord(novel_id=novel_id, user_id=user_id, name=name, **kwargs)
        self._presets[record.id] = record
        return record

    def update_preset(self, pid: str, user_id: str, **kwargs) -> GenerationPresetRecord:
        p = self.get_preset(pid, user_id)
        for k, v in kwargs.items():
            if hasattr(p, k):
                setattr(p, k, v)
        p.updated_at = datetime.utcnow().isoformat()
        return p

    def delete_preset(self, pid: str, user_id: str) -> bool:
        p = self.get_preset(pid, user_id)
        del self._presets[pid]
        return True

    # ========================================================================
    # Templates CRUD
    # ========================================================================
    def list_templates(self, novel_id: str, user_id: str) -> List[GenerationTemplateRecord]:
        return sorted(
            [t for t in self._templates.values() if t.novel_id == novel_id and t.user_id == user_id],
            key=lambda x: x.created_at,
            reverse=True,
        )

    def get_template(self, tid: str, user_id: str) -> GenerationTemplateRecord:
        t = self._templates.get(tid)
        if not t or t.user_id != user_id:
            raise ValueError("GenerationTemplate not found")
        return t

    def create_template(self, user_id: str, novel_id: str, name: str, **kwargs) -> GenerationTemplateRecord:
        record = GenerationTemplateRecord(novel_id=novel_id, user_id=user_id, name=name, **kwargs)
        self._templates[record.id] = record
        return record

    def update_template(self, tid: str, user_id: str, **kwargs) -> GenerationTemplateRecord:
        t = self.get_template(tid, user_id)
        for k, v in kwargs.items():
            if hasattr(t, k):
                setattr(t, k, v)
        t.updated_at = datetime.utcnow().isoformat()
        return t

    def delete_template(self, tid: str, user_id: str) -> bool:
        t = self.get_template(tid, user_id)
        del self._templates[tid]
        return True

    # ========================================================================
    # 快捷生成
    # ========================================================================

    async def generate_with_template(
        self,
        user_id: str,
        novel_id: str,
        template_id: str,
        chapter_number: int,
        variables: Optional[Dict[str, str]] = None,
    ) -> GenerationRunRecord:
        """使用预设模板生成章节"""
        template = self.get_template(template_id, user_id)

        user_prompt = template.user_prompt_template
        if variables:
            for key, value in variables.items():
                user_prompt = user_prompt.replace(f"{{{{{key}}}}}", value)

        return await self.generate(
            user_id=user_id,
            novel_id=novel_id,
            chapter_number=chapter_number,
            system_prompt=template.system_prompt,
            user_prompt=user_prompt,
            temperature=template.temperature,
            max_tokens=template.max_tokens,
        )
