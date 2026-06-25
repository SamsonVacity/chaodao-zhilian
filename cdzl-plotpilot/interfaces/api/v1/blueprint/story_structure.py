"""
故事结构 API
"""

from typing import Optional, List
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel

from application.blueprint.services.story_structure_service import StoryStructureService
from application.blueprint.services.continuous_planning_service import ContinuousPlanningService
from interfaces.api.dependencies import get_chapter_renumber_coordinator, get_current_user, verify_novel_ownership
from infrastructure.persistence.database.story_node_repository import StoryNodeRepository
from infrastructure.persistence.database.chapter_element_repository import ChapterElementRepository
from infrastructure.persistence.database.sqlite_chapter_repository import SqliteChapterRepository
from infrastructure.persistence.database.connection import get_database
from application.paths import get_db_path
import os


router = APIRouter(tags=["story-structure"])


def get_planning_service() -> ContinuousPlanningService:
    """获取 AI 规划服务实例"""
    db_path = get_db_path()
    story_node_repo = StoryNodeRepository(db_path)
    chapter_element_repo = ChapterElementRepository(db_path)

    # 使用统一的动态 LLM 服务（支持 OpenAI 兼容模型）
    from interfaces.api.dependencies import get_llm_service, get_bible_repository, get_novel_repository
    llm_service = get_llm_service()

    from application.world.services.bible_service import BibleService
    bible_service = BibleService(get_bible_repository())

    return ContinuousPlanningService(
        story_node_repo,
        chapter_element_repo,
        llm_service,
        bible_service,
        chapter_repository=SqliteChapterRepository(get_database()),
        novel_repository=get_novel_repository(),
    )


def get_service(
    planning_service: ContinuousPlanningService = Depends(get_planning_service)
) -> StoryStructureService:
    """获取故事结构服务实例

    注入 AI 规划服务，使 create_default_structure 方法能够使用 AI 动态生成结构。
    """
    db_path = get_db_path()
    repository = StoryNodeRepository(db_path)
    chapter_repo = SqliteChapterRepository(get_database())
    return StoryStructureService(
        repository,
        chapter_repository=chapter_repo,
        chapter_renumber_coordinator=get_chapter_renumber_coordinator(),
        planning_service=planning_service
    )


class CreateNodeRequest(BaseModel):
    """创建节点请求"""
    node_type: str  # "part" | "volume" | "act"
    number: int
    title: str
    parent_id: Optional[str] = None
    description: Optional[str] = None
    order_index: Optional[int] = None


class UpdateNodeRequest(BaseModel):
    """更新节点请求"""
    title: Optional[str] = None
    description: Optional[str] = None
    number: Optional[int] = None


class ReorderRequest(BaseModel):
    """重新排序请求"""
    node_ids: List[str]


@router.get("/novels/{novel_id}/structure")
async def get_structure_tree(
    novel_id: str,
        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        return await service.get_tree(novel_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/novels/{novel_id}/structure/children")
async def get_children(
    novel_id: str,    parent_id: Optional[str] = None,

        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        return {
            "parent_id": parent_id,
            "children": await service.get_children(novel_id, parent_id)
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/novels/{novel_id}/structure/nodes")
async def create_node(
    novel_id: str,    request: CreateNodeRequest,

        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        node = await service.create_node(
            novel_id=novel_id,
            node_type=request.node_type,
            number=request.number,
            title=request.title,
            parent_id=request.parent_id,
            description=request.description,
            order_index=request.order_index
        )
        return {"success": True, "node": node}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.put("/novels/{novel_id}/structure/nodes/{node_id}")
async def update_node(
    novel_id: str,    node_id: str,    request: UpdateNodeRequest,


        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        node = await service.update_node(
            node_id=node_id,
            title=request.title,
            description=request.description,
            number=request.number
        )
        return {"success": True, "node": node}
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.delete("/novels/{novel_id}/structure/nodes/{node_id}")
async def delete_node(
    novel_id: str,    node_id: str,

        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        success = await service.delete_node(node_id)
        if not success:
            raise HTTPException(status_code=404, detail="Node not found")
        return {"success": True}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/novels/{novel_id}/structure/reorder")
async def reorder_nodes(
    novel_id: str,    request: ReorderRequest,

        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        nodes = await service.reorder_nodes(request.node_ids)
        return {"success": True, "nodes": nodes}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/novels/{novel_id}/structure/update-ranges")
async def update_chapter_ranges(
    novel_id: str,
        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        await service.update_chapter_ranges(novel_id)
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


class CreateDefaultStructureRequest(BaseModel):
    """创建默认结构请求"""
    total_chapters: int = 100
    structure_preference: Optional[dict] = None  # 极速模式为 None，精密模式为 {"parts": 3, ...}


@router.post("/novels/{novel_id}/structure/create-default")
async def create_default_structure(
    novel_id: str,    request: CreateDefaultStructureRequest,

        user: dict = Depends(get_current_user),
    service: StoryStructureService = Depends(get_service)
):
    await verify_novel_ownership(novel_id, user)
    try:
        result = await service.create_default_structure(
            novel_id=novel_id,
            total_chapters=request.total_chapters,
            structure_preference=request.structure_preference
        )
        return {"success": True, "structure": result}
    except RuntimeError as e:
        # 配置错误（如 planning_service 未注入）
        raise HTTPException(status_code=503, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
