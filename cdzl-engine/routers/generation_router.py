"""
Generation Router — 章节生成 API

端点：
- GenerationRun CRUD + generate
- GenerationPreset CRUD
- GenerationTemplate CRUD
- generate-with-template
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Any, Dict, Optional

router = APIRouter(prefix="/api/v1/engine/generation", tags=["Generation"])

# 服务实例（由 main.py 注入）
_generation_service = None


def set_generation_service(service):
    global _generation_service
    _generation_service = service


# ============================================================================
# Request Models - Runs
# ============================================================================

class CreateRunRequest(BaseModel):
    novelId: str
    promptNodeKey: str = "generate_chapter"
    inputParams: Optional[Dict[str, Any]] = None


class GenerateRequest(BaseModel):
    novelId: str
    chapterNumber: int = 1
    promptNodeKey: str = "generate_chapter"
    inputParams: Optional[Dict[str, Any]] = None
    systemPrompt: Optional[str] = None
    temperature: float = 0.7
    maxTokens: int = 3000


# ============================================================================
# Request Models - Presets
# ============================================================================

class CreatePresetRequest(BaseModel):
    novelId: str
    name: str
    description: str = ""
    config: str = "{}"
    isDefault: bool = False


class UpdatePresetRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    config: Optional[str] = None
    isDefault: Optional[bool] = None


# ============================================================================
# Request Models - Templates
# ============================================================================

class CreateTemplateRequest(BaseModel):
    novelId: str
    name: str
    description: str = ""
    systemPrompt: str = ""
    userPromptTemplate: str = ""
    temperature: float = 0.7
    maxTokens: int = 3000


class UpdateTemplateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    systemPrompt: Optional[str] = None
    userPromptTemplate: Optional[str] = None
    temperature: Optional[float] = None
    maxTokens: Optional[int] = None


class GenerateWithTemplateRequest(BaseModel):
    novelId: str
    templateId: str
    chapterNumber: int
    variables: Optional[Dict[str, str]] = None


# ============================================================================
# Helper
# ============================================================================

def _camel_to_snake(d: dict) -> dict:
    mapping = {
        "novelId": "novel_id",
        "promptNodeKey": "prompt_node_key",
        "inputParams": "input_params",
        "systemPrompt": "system_prompt",
        "maxTokens": "max_tokens",
        "isDefault": "is_default",
        "userPromptTemplate": "user_prompt_template",
        "templateId": "template_id",
        "chapterNumber": "chapter_number",
    }
    return {mapping.get(k, k): v for k, v in d.items()}


# ============================================================================
# Generation Runs
# ============================================================================

@router.get("/runs/novel/{novel_id}")
async def list_runs(novel_id: str, userId: str = Query(..., alias="userId")):
    return _generation_service.list_runs(novel_id, userId)


@router.get("/runs/{rid}")
async def get_run(rid: str, userId: str = Query(..., alias="userId")):
    try:
        return _generation_service.get_run(rid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/runs")
async def create_run(body: CreateRunRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    prompt_node_key = kwargs.pop("prompt_node_key", "generate_chapter")
    return _generation_service.create_run(userId, novel_id, prompt_node_key, **kwargs)


@router.post("/generate")
async def generate_chapter(body: GenerateRequest, userId: str = Query(..., alias="userId")):
    """直接生成章节内容"""
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    return await _generation_service.generate(userId, novel_id, **kwargs)


@router.post("/generate-with-template")
async def generate_with_template(body: GenerateWithTemplateRequest, userId: str = Query(..., alias="userId")):
    """使用预设模板生成章节"""
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        novel_id = kwargs.pop("novel_id", "")
        template_id = kwargs.pop("template_id", "")
        chapter_number = kwargs.pop("chapter_number", 1)
        variables = kwargs.pop("variables", None)
        return await _generation_service.generate_with_template(
            userId, novel_id, template_id, chapter_number, variables,
        )
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Presets
# ============================================================================

@router.get("/presets/novel/{novel_id}")
async def list_presets(novel_id: str, userId: str = Query(..., alias="userId")):
    return _generation_service.list_presets(novel_id, userId)


@router.get("/presets/{pid}")
async def get_preset(pid: str, userId: str = Query(..., alias="userId")):
    try:
        return _generation_service.get_preset(pid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/presets")
async def create_preset(body: CreatePresetRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    name = kwargs.pop("name", "")
    return _generation_service.create_preset(userId, novel_id, name, **kwargs)


@router.patch("/presets/{pid}")
async def update_preset(pid: str, body: UpdatePresetRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _generation_service.update_preset(pid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/presets/{pid}")
async def delete_preset(pid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _generation_service.delete_preset(pid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Templates
# ============================================================================

@router.get("/templates/novel/{novel_id}")
async def list_templates(novel_id: str, userId: str = Query(..., alias="userId")):
    return _generation_service.list_templates(novel_id, userId)


@router.get("/templates/{tid}")
async def get_template(tid: str, userId: str = Query(..., alias="userId")):
    try:
        return _generation_service.get_template(tid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/templates")
async def create_template(body: CreateTemplateRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    name = kwargs.pop("name", "")
    return _generation_service.create_template(userId, novel_id, name, **kwargs)


@router.patch("/templates/{tid}")
async def update_template(tid: str, body: UpdateTemplateRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _generation_service.update_template(tid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/templates/{tid}")
async def delete_template(tid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _generation_service.delete_template(tid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))
