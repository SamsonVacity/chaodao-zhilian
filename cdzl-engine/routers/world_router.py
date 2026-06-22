"""World Router — 世界观构建 API"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List

from ..services.llm_service import llm_service

router = APIRouter(tags=["world"])


class GenerateSettingRequest(BaseModel):
    novel_id: str
    category: str = "GEOGRAPHY"  # GEOGRAPHY/HISTORY/CULTURE/MAGIC/TECHNOLOGY/POLITICS
    name: str = ""
    existing_settings: Optional[List[dict]] = []

class ExtractRelationsRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""

class SuggestChronicleRequest(BaseModel):
    novel_id: str
    chapter_number: int = 1
    chapter_content: str = ""
    existing_chronicles: Optional[List[dict]] = []


@router.post("/api/v1/engine/world/generate-setting")
async def generate_setting(req: GenerateSettingRequest):
    """LLM 生成世界观设定"""
    prompt = f"""请为小说生成"{req.category}"类别的世界观设定，名称为"{req.name}"。

已有设定：{req.existing_settings}

请以 JSON 格式返回：
{{
  "name": "{req.name}",
  "category": "{req.category}",
  "description": "详细描述",
  "details": {{
    "历史渊源": "...",
    "文化特点": "...",
    "相关角色": "..."
  }}
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/world/extract-relations")
async def extract_relations(req: ExtractRelationsRequest):
    """从章节中提取知识图谱关系"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请从以下小说章节中提取实体之间的关系。

【章节内容】
{req.chapter_content[:3000]}

请以 JSON 格式返回：
{{
  "relations": [
    {{"source": "实体A", "source_type": "类型", "target": "实体B", "target_type": "类型", "relation": "关系描述", "relation_type": "关系种类"}}
  ]
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")

@router.post("/api/v1/engine/world/suggest-chronicle")
async def suggest_chronicle(req: SuggestChronicleRequest):
    """从章节中提取编年史事件"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    prompt = f"""请从以下小说第{req.chapter_number}章中提取重要事件，编入时间线。

【章节内容】
{req.chapter_content[:3000]}
已有事件：{req.existing_chronicles}

请以 JSON 格式返回：
{{
  "events": [
    {{"event_name": "事件名", "chapter": {req.chapter_number}, "description": "描述", "participants": ["角色"], "significance": "重要性"}}
  ]
}}"""

    try:
        result = await llm_service.structured_json_generate(prompt)
        return {"code": 200, "data": result}
    except Exception as e:
        raise HTTPException(500, f"LLM 调用失败: {e}")
