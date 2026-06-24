"""World Router — 世界观构建 API（重构：使用 WorldService）"""

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from typing import Optional, List

from services.world_service import world_service

router = APIRouter(tags=["world"])


class GenerateSettingRequest(BaseModel):
    novel_id: str
    category: str = "GEOGRAPHY"
    name: str = ""
    existing_settings: Optional[List[dict]] = []

class GenerateBatchRequest(BaseModel):
    novel_id: str
    categories: List[str] = ["GEOGRAPHY", "HISTORY", "CULTURE"]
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

class ConsistencyCheckRequest(BaseModel):
    novel_id: str
    settings: List[dict]
    chapter_content: str = ""


@router.post("/api/v1/engine/world/generate-setting")
async def generate_setting(req: GenerateSettingRequest):
    """LLM 生成世界观设定"""
    try:
        result = await world_service.generate_setting(
            novel_id=req.novel_id,
            category=req.category,
            name=req.name,
            existing_settings=req.existing_settings,
        )
        return {"code": 200, "data": result.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"世界观设定生成失败: {e}")


@router.post("/api/v1/engine/world/generate-batch")
async def generate_batch(req: GenerateBatchRequest):
    """批量生成多个类别的世界观设定"""
    try:
        results = await world_service.generate_batch(
            novel_id=req.novel_id,
            categories=req.categories,
            existing_settings=req.existing_settings,
        )
        return {"code": 200, "data": [r.to_dict() for r in results]}
    except Exception as e:
        raise HTTPException(500, f"批量生成失败: {e}")


@router.post("/api/v1/engine/world/extract-relations")
async def extract_relations(req: ExtractRelationsRequest):
    """从章节中提取知识图谱关系"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        relations = await world_service.extract_relations(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": [r.to_dict() for r in relations]}
    except Exception as e:
        raise HTTPException(500, f"关系提取失败: {e}")


@router.post("/api/v1/engine/world/suggest-chronicle")
async def suggest_chronicle(req: SuggestChronicleRequest):
    """从章节中提取编年史事件"""
    if not req.chapter_content.strip():
        raise HTTPException(400, "章节内容不能为空")

    try:
        events = await world_service.suggest_chronicle(
            novel_id=req.novel_id,
            chapter_number=req.chapter_number,
            chapter_content=req.chapter_content,
            existing_chronicles=req.existing_chronicles,
        )
        return {"code": 200, "data": [e.to_dict() for e in events]}
    except Exception as e:
        raise HTTPException(500, f"编年史提取失败: {e}")


@router.post("/api/v1/engine/world/check-consistency")
async def check_consistency(req: ConsistencyCheckRequest):
    """检查设定一致性"""
    try:
        report = await world_service.check_consistency(
            novel_id=req.novel_id,
            settings=req.settings,
            chapter_content=req.chapter_content,
        )
        return {"code": 200, "data": report.to_dict()}
    except Exception as e:
        raise HTTPException(500, f"一致性检查失败: {e}")
