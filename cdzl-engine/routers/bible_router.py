"""
Bible Router — 写作圣经/设定集 API

端点：
- Character CRUD
- CharacterRelation CRUD
- WorldSetting CRUD
- Location CRUD
- Timeline CRUD
- 聚合查询：bible-snapshot
"""

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field
from typing import Optional

router = APIRouter(prefix="/api/v1/engine/bible", tags=["Bible"])

# 服务实例（由 main.py 注入）
_bible_service = None


def set_bible_service(service):
    global _bible_service
    _bible_service = service


# ============================================================================
# Request Models - Characters
# ============================================================================

class CreateCharacterRequest(BaseModel):
    novelId: str
    name: str
    role: str = "supporting"
    age: Optional[int] = None
    gender: str = ""
    appearance: str = ""
    personality: str = ""
    background: str = ""
    motivation: str = ""
    arcSummary: str = ""
    notes: str = ""


class UpdateCharacterRequest(BaseModel):
    name: Optional[str] = None
    role: Optional[str] = None
    age: Optional[int] = None
    gender: Optional[str] = None
    appearance: Optional[str] = None
    personality: Optional[str] = None
    background: Optional[str] = None
    motivation: Optional[str] = None
    arcSummary: Optional[str] = None
    notes: Optional[str] = None


# ============================================================================
# Request Models - Relations
# ============================================================================

class CreateRelationRequest(BaseModel):
    novelId: str
    characterAId: str
    characterBId: str
    relationType: str = "neutral"
    description: str = ""
    intensity: int = 5
    history: str = ""


class UpdateRelationRequest(BaseModel):
    relationType: Optional[str] = None
    description: Optional[str] = None
    intensity: Optional[int] = None
    history: Optional[str] = None


# ============================================================================
# Request Models - World Settings
# ============================================================================

class CreateWorldSettingRequest(BaseModel):
    novelId: str
    category: str
    key: str
    value: str
    description: str = ""
    sortOrder: int = 0


class UpdateWorldSettingRequest(BaseModel):
    category: Optional[str] = None
    key: Optional[str] = None
    value: Optional[str] = None
    description: Optional[str] = None
    sortOrder: Optional[int] = None


# ============================================================================
# Request Models - Locations
# ============================================================================

class CreateLocationRequest(BaseModel):
    novelId: str
    name: str
    type: str = "general"
    description: str = ""
    significance: str = ""
    parentLocationId: Optional[str] = None


class UpdateLocationRequest(BaseModel):
    name: Optional[str] = None
    type: Optional[str] = None
    description: Optional[str] = None
    significance: Optional[str] = None
    parentLocationId: Optional[str] = None


# ============================================================================
# Request Models - Timelines
# ============================================================================

class CreateTimelineRequest(BaseModel):
    novelId: str
    title: str
    description: str = ""
    eventDate: str = ""
    sortOrder: int = 0
    significance: str = "minor"
    relatedCharacterIds: str = ""
    relatedLocationIds: str = ""


class UpdateTimelineRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    eventDate: Optional[str] = None
    sortOrder: Optional[int] = None
    significance: Optional[str] = None
    relatedCharacterIds: Optional[str] = None
    relatedLocationIds: Optional[str] = None


# ============================================================================
# Helper: convert camelCase to snake_case
# ============================================================================

def _camel_to_snake(d: dict) -> dict:
    """Convert camelCase keys to snake_case"""
    mapping = {
        "novelId": "novel_id",
        "characterAId": "character_a_id",
        "characterBId": "character_b_id",
        "relationType": "relation_type",
        "sortOrder": "sort_order",
        "eventDate": "event_date",
        "relatedCharacterIds": "related_character_ids",
        "relatedLocationIds": "related_location_ids",
        "parentLocationId": "parent_location_id",
        "arcSummary": "arc_summary",
    }
    result = {}
    for k, v in d.items():
        new_key = mapping.get(k, k)
        result[new_key] = v
    return result


# ============================================================================
# Characters
# ============================================================================

@router.get("/characters/novel/{novel_id}")
async def list_characters(novel_id: str, userId: str = Query(..., alias="userId")):
    return _bible_service.list_characters(novel_id, userId)


@router.get("/characters/{cid}")
async def get_character(cid: str, userId: str = Query(..., alias="userId")):
    try:
        return _bible_service.get_character(cid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/characters")
async def create_character(body: CreateCharacterRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    kwargs.pop("userId", None)
    novel_id = kwargs.pop("novel_id", "")
    name = kwargs.pop("name", "")
    return _bible_service.create_character(userId, novel_id, name, **kwargs)


@router.patch("/characters/{cid}")
async def update_character(cid: str, body: UpdateCharacterRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _bible_service.update_character(cid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/characters/{cid}")
async def delete_character(cid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _bible_service.delete_character(cid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Character Relations
# ============================================================================

@router.get("/relations/novel/{novel_id}")
async def list_relations(novel_id: str, userId: str = Query(..., alias="userId")):
    return _bible_service.list_relations(novel_id, userId)


@router.get("/relations/{rid}")
async def get_relation(rid: str, userId: str = Query(..., alias="userId")):
    try:
        return _bible_service.get_relation(rid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/relations")
async def create_relation(body: CreateRelationRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    return _bible_service.create_relation(userId, **kwargs)


@router.patch("/relations/{rid}")
async def update_relation(rid: str, body: UpdateRelationRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _bible_service.update_relation(rid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/relations/{rid}")
async def delete_relation(rid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _bible_service.delete_relation(rid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# World Settings
# ============================================================================

@router.get("/world-settings/novel/{novel_id}")
async def list_world_settings(novel_id: str, userId: str = Query(..., alias="userId")):
    return _bible_service.list_world_settings(novel_id, userId)


@router.get("/world-settings/{wid}")
async def get_world_setting(wid: str, userId: str = Query(..., alias="userId")):
    try:
        return _bible_service.get_world_setting(wid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/world-settings")
async def create_world_setting(body: CreateWorldSettingRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    category = kwargs.pop("category", "")
    key = kwargs.pop("key", "")
    value = kwargs.pop("value", "")
    return _bible_service.create_world_setting(userId, novel_id, category, key, value, **kwargs)


@router.patch("/world-settings/{wid}")
async def update_world_setting(wid: str, body: UpdateWorldSettingRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _bible_service.update_world_setting(wid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/world-settings/{wid}")
async def delete_world_setting(wid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _bible_service.delete_world_setting(wid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Locations
# ============================================================================

@router.get("/locations/novel/{novel_id}")
async def list_locations(novel_id: str, userId: str = Query(..., alias="userId")):
    return _bible_service.list_locations(novel_id, userId)


@router.get("/locations/{lid}")
async def get_location(lid: str, userId: str = Query(..., alias="userId")):
    try:
        return _bible_service.get_location(lid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/locations")
async def create_location(body: CreateLocationRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    name = kwargs.pop("name", "")
    return _bible_service.create_location(userId, novel_id, name, **kwargs)


@router.patch("/locations/{lid}")
async def update_location(lid: str, body: UpdateLocationRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _bible_service.update_location(lid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/locations/{lid}")
async def delete_location(lid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _bible_service.delete_location(lid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# Timelines
# ============================================================================

@router.get("/timelines/novel/{novel_id}")
async def list_timelines(novel_id: str, userId: str = Query(..., alias="userId")):
    return _bible_service.list_timelines(novel_id, userId)


@router.get("/timelines/{tid}")
async def get_timeline(tid: str, userId: str = Query(..., alias="userId")):
    try:
        return _bible_service.get_timeline(tid, userId)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.post("/timelines")
async def create_timeline(body: CreateTimelineRequest, userId: str = Query(..., alias="userId")):
    kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
    novel_id = kwargs.pop("novel_id", "")
    title = kwargs.pop("title", "")
    return _bible_service.create_timeline(userId, novel_id, title, **kwargs)


@router.patch("/timelines/{tid}")
async def update_timeline(tid: str, body: UpdateTimelineRequest, userId: str = Query(..., alias="userId")):
    try:
        kwargs = _camel_to_snake(body.model_dump(exclude_none=True))
        return _bible_service.update_timeline(tid, userId, **kwargs)
    except ValueError as e:
        raise HTTPException(404, str(e))


@router.delete("/timelines/{tid}")
async def delete_timeline(tid: str, userId: str = Query(..., alias="userId")):
    try:
        return {"ok": _bible_service.delete_timeline(tid, userId)}
    except ValueError as e:
        raise HTTPException(404, str(e))


# ============================================================================
# 聚合查询
# ============================================================================

@router.get("/snapshot/{novel_id}")
async def get_bible_snapshot(novel_id: str, userId: str = Query(..., alias="userId")):
    """获取小说的完整设定集快照"""
    return _bible_service.get_bible_snapshot(novel_id, userId)
