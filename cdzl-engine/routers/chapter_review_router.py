"""
章节评审 API (P1)
- POST /review            — 综合评审章节（7 维度）
- POST /check-consistency — 叙事一致性检查
- POST /suggest-revisions — 修改建议
- POST /full-review       — 完整评审流程
"""
import logging
from typing import List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from services.chapter_review_service import chapter_review_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/chapter-review", tags=["Chapter-Review"])


# ==================== 请求/响应模型 ====================

class ReviewRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    title: str = Field(default="", description="章节标题")
    chapter_number: int = Field(default=0, description="章节编号")
    context: Optional[str] = Field(default=None, description="小说上下文（角色/世界观/伏笔等 JSON）")
    model: Optional[str] = Field(default=None, description="模型名称")


class ConsistencyCheckRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    context: Optional[str] = Field(default=None, description="前文上下文（角色设定/世界观/时间线等 JSON）")
    model: Optional[str] = Field(default=None, description="模型名称")


class SuggestRevisionsRequest(BaseModel):
    chapter_number: int = Field(default=0, description="章节编号")
    review: dict = Field(..., description="评审结果")


class FullReviewRequest(BaseModel):
    content: str = Field(..., description="章节文本")
    title: str = Field(default="", description="章节标题")
    chapter_number: int = Field(default=0, description="章节编号")
    context: Optional[str] = Field(default=None, description="小说上下文")
    model: Optional[str] = Field(default=None, description="模型名称")


# ==================== 路由 ====================

@router.get("/health")
async def health():
    return {"status": "ok", "service": "chapter-review"}


@router.post("/review")
async def review_chapter(request: ReviewRequest):
    """综合评审章节（7 维度）"""
    try:
        result = await chapter_review_service.review_chapter(
            content=request.content,
            title=request.title,
            chapter_number=request.chapter_number,
            context=request.context,
            model=request.model,
        )
        return {"success": True, "data": result.to_dict()}
    except Exception as e:
        logger.error(f"Chapter review failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/check-consistency")
async def check_consistency(request: ConsistencyCheckRequest):
    """叙事一致性检查"""
    try:
        result = await chapter_review_service.check_consistency(
            content=request.content,
            context=request.context,
            model=request.model,
        )
        return {"success": True, "data": result.to_dict()}
    except Exception as e:
        logger.error(f"Consistency check failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/suggest-revisions")
async def suggest_revisions(request: SuggestRevisionsRequest):
    """基于评审结果生成修改建议"""
    try:
        from services.chapter_review_service import ChapterReviewResult

        review = ChapterReviewResult(**request.review)
        suggestions = chapter_review_service.suggest_revisions(
            chapter_number=request.chapter_number,
            review=review,
        )
        return {"success": True, "data": [s.to_dict() for s in suggestions]}
    except Exception as e:
        logger.error(f"Suggest revisions failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/full-review")
async def full_review(request: FullReviewRequest):
    """完整评审流程（评审 + 一致性 + 修改建议）"""
    try:
        result = await chapter_review_service.full_review(
            content=request.content,
            title=request.title,
            chapter_number=request.chapter_number,
            context=request.context,
            model=request.model,
        )
        return {"success": True, "data": result}
    except Exception as e:
        logger.error(f"Full review failed: {e}", exc_info=True)
        raise HTTPException(status_code=500, detail=str(e))
