"""
Knowledge Router — 知识库 API

端点：
- Triple CRUD
- ChapterSummary CRUD
- KnowledgeNote CRUD
- 知识搜索 (search)
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Optional

router = APIRouter(prefix="/api/v1/engine/knowledge", tags=["Knowledge"])

# 服务实例（由 main.py 注入）
_knowledge_service = None


def set_knowledge_service(service):
    global _knowledge_service
    _knowledge_service = service


# ============================================================================
# Request Models - Triples
# ============================================================================

class CreateTripleRequest(BaseModel):
    novelId: str
    subject: str
    predicate: str
    object: str  # 注意：Python 保留字，需要用 model_dump
    confidence: float = 1.0
    sourceChapterId: Optional[str] = None


class UpdateTripleRequest(BaseModel):
    subject: Optional[str] = None
    predicate: Optional[str] = None
    object: Optional[str] = None
    confidence: Optional[float] = None
    sourceChapterId: Optional[str] = None


# ============================================================================
# Request Models - Chapter Summaries
# ============================================================================

class CreateChapterSummaryRequest(BaseModel):
    novelId: str
    chapterNumber: int
    summary: str
    chapterId: Optional[str] = None
    keyEvents: str = "[]"
    charactersAppeared: str = "[]"
    wordCount: int = 0
    tensionScore: int = 0


class UpdateChapterSummaryRequest(BaseModel):
    summary: Optional[str] = None
    keyEvents: Optional[str] = None
    charactersAppeared: Optional[str] = None
    wordCount: Optional[int] = None
    tensionScore: Optional[int] = None


# ============================================================================
# Request Models - Knowledge Notes
# ============================================================================

class CreateKnowledgeNoteRequest(BaseModel):
    novelId: str
    title: str
    content: str = ""
    tags: str = "[]"
    category: str = "general"
    pinned: bool = False


class UpdateKnowledgeNoteRequest(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    tags: Optional[str] = None
    category: Optional[str] = None
    pinned: Optional[bool] = None


# ============================================================================
# Helper
# ============================================================================

def _camel_to_snake(d: dict) -> dict:
    mapping = {
        "novelId": "novel_id",
        "chapterNumber": "chapter_number",
        "chapterId": "chapter_id",
        "keyEvents": "key_events",
        "charactersAppeared": "characters_appeared",
        "wordCount": "word_count",
        "tensionScore": "tension_score",
        "sourceChapterId": "source_chapter_id",
    }
    return {mapping.get(k, k): v for k, v in d.items()}


# ============================================================================
# Triples
# ============================================================================

@router.get("/triples/novel/{novel_id}")
async def list_triples(novel_id: str, userId: str = Query(..., alias="userId")):
    return _knowledge_service.list_triples(novel_id, userId)


@router.get("/triples/{tid}")
async def get_triple(tid: str, userId: str = Query(..., alias="userId")):
    try:
        return _knowledge_service.get_triple(tid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/triples")
async def create_triple(body: CreateTripleRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    subject = kwargs.pop("subject", "")
    predicate = kwargs.pop("predicate", "")
    obj = kwargs.pop("object", "")
    return _knowledge_service.create_triple(userId, novel_id, subject, predicate, obj, **kwargs)


@router.patch("/triples/{tid}")
async def update_triple(tid: str, body: UpdateTripleRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        # Rename 'object' field
        if "object" in kwargs:
            kwargs["object"] = kwargs.pop("object")  # keep as 'object' for the dataclass
        return _knowledge_service.update_triple(tid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/triples/{tid}")
async def delete_triple(tid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _knowledge_service.delete_triple(tid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Chapter Summaries
# ============================================================================

@router.get("/chapter-summaries/novel/{novel_id}")
async def list_chapter_summaries(novel_id: str):
    return _knowledge_service.list_chapter_summaries(novel_id)


@router.get("/chapter-summaries/{sid}")
async def get_chapter_summary(sid: str):
    try:
        return _knowledge_service.get_chapter_summary(sid)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/chapter-summaries")
async def create_chapter_summary(body: CreateChapterSummaryRequest):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    chapter_number = kwargs.pop("chapter_number", 0)
    summary = kwargs.pop("summary", "")
    return _knowledge_service.create_chapter_summary(novel_id, chapter_number, summary, **kwargs)


@router.patch("/chapter-summaries/{sid}")
async def update_chapter_summary(sid: str, body: UpdateChapterSummaryRequest):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _knowledge_service.update_chapter_summary(sid, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/chapter-summaries/{sid}")
async def delete_chapter_summary(sid: str):
    try:
        return {"ok": _knowledge_service.delete_chapter_summary(sid)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Knowledge Notes
# ============================================================================

@router.get("/notes/novel/{novel_id}")
async def list_notes(novel_id: str, userId: str = Query(..., alias="userId")):
    return _knowledge_service.list_notes(novel_id, userId)


@router.get("/notes/{nid}")
async def get_note(nid: str, userId: str = Query(..., alias="userId")):
    try:
        return _knowledge_service.get_note(nid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/notes")
async def create_note(body: CreateKnowledgeNoteRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    title = kwargs.pop("title", "")
    return _knowledge_service.create_note(userId, novel_id, title, **kwargs)


@router.patch("/notes/{nid}")
async def update_note(nid: str, body: UpdateKnowledgeNoteRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _knowledge_service.update_note(nid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/notes/{nid}")
async def delete_note(nid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _knowledge_service.delete_note(nid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# 知识搜索
# ============================================================================

@router.get("/search/{novel_id}")
async def search_knowledge(novel_id: str, q: str = Query(..., description="搜索关键词")):
    """在知识库中搜索相关内容"""
    return _knowledge_service.search_knowledge(novel_id, q)
