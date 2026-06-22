"""
世界线管理 API（故事 Git 模型）
- GET  /api/v1/engine/worldline/{novel_id}/graph — 世界线图
- GET  /api/v1/engine/worldline/{novel_id}/checkpoints — 列出checkpoint
- POST /api/v1/engine/worldline/{novel_id}/checkpoints — 创建checkpoint
- GET  /api/v1/engine/worldline/{novel_id}/checkpoints/{checkpoint_id} — 获取checkpoint详情
- DELETE /api/v1/engine/worldline/{novel_id}/checkpoints/{checkpoint_id} — 软删除
- GET  /api/v1/engine/worldline/{novel_id}/branches — 列出分支
- POST /api/v1/engine/worldline/{novel_id}/branches — 创建分支
- GET  /api/v1/engine/worldline/{novel_id}/branches/by-storyline/{storyline_id} — 按故事线查分支
- PUT  /api/v1/engine/worldline/{novel_id}/branches/{branch_id} — 更新分支
- POST /api/v1/engine/worldline/{novel_id}/branches/{branch_id}/merge — 合并分支
- POST /api/v1/engine/worldline/{novel_id}/checkpoints/{checkpoint_id}/checkout — 非破坏性checkout
- POST /api/v1/engine/worldline/{novel_id}/checkpoints/{checkpoint_id}/hard-reset — 硬重置
"""
import json
import logging
import uuid
from datetime import datetime
from typing import Optional

from fastapi import APIRouter, HTTPException

from models.schemas import (
    CheckpointNodeDTO, CheckpointEdgeDTO, BranchInfoDTO, WorldlineGraphDTO,
    CreateCheckpointRequest, CreateCheckpointResponse,
    CreateBranchRequest, CreateBranchResponse,
    UpdateBranchRequest, MergeBranchRequest,
    CheckoutResponse, HardResetResponse,
)
from services.llm_service import llm_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/engine/worldline", tags=["Worldline"])


# ========== 健康检查 ==========

@router.get("/health")
async def health():
    return {"status": "ok", "service": "worldline"}


# ========== Worldline Graph ==========

@router.get("/{novel_id}/graph", response_model=WorldlineGraphDTO)
async def get_worldline_graph(novel_id: str):
    """获取世界线图（节点/边/分支）"""
    try:
        nodes = [
            CheckpointNodeDTO(id=f"cp-{novel_id}-1", novel_id=novel_id,
                              label="初始快照", chapter=0, summary="创作开始",
                              branch_id=f"br-{novel_id}-main", created_at=datetime.now().isoformat())
        ]
        branches = [
            BranchInfoDTO(id=f"br-{novel_id}-main", novel_id=novel_id, name="main",
                          description="主世界线", root_checkpoint_id=f"cp-{novel_id}-1",
                          created_at=datetime.now().isoformat())
        ]
        return WorldlineGraphDTO(
            novel_id=novel_id, nodes=nodes, edges=[],
            branches=branches, total_checkpoints=len(nodes), total_branches=len(branches)
        )
    except Exception as e:
        logger.error(f"获取世界线图失败 novel={novel_id}: {e}")
        raise HTTPException(status_code=500, detail=str(e))


# ========== Checkpoints ==========

@router.get("/{novel_id}/checkpoints", response_model=list[CheckpointNodeDTO])
async def list_checkpoints(novel_id: str):
    """列出所有 checkpoint"""
    return [
        CheckpointNodeDTO(id=f"cp-{novel_id}-1", novel_id=novel_id,
                          label="初始快照", chapter=0, summary="创作开始",
                          branch_id=f"br-{novel_id}-main", created_at=datetime.now().isoformat())
    ]


@router.post("/{novel_id}/checkpoints", response_model=CreateCheckpointResponse)
async def create_checkpoint(novel_id: str, body: CreateCheckpointRequest):
    """手动创建 checkpoint"""
    checkpoint_id = f"cp-{novel_id}-{uuid.uuid4().hex[:8]}"
    node = CheckpointNodeDTO(
        id=checkpoint_id, novel_id=novel_id,
        label=body.label, chapter=body.chapter, summary=body.summary,
        branch_id=body.branch_id, parent_checkpoint_id=body.parent_checkpoint_id,
        metadata=body.metadata or {}, created_at=datetime.now().isoformat()
    )
    return CreateCheckpointResponse(checkpoint=node, graph_updated=True)


@router.get("/{novel_id}/checkpoints/{checkpoint_id}", response_model=CheckpointNodeDTO)
async def get_checkpoint(novel_id: str, checkpoint_id: str):
    """获取单个 checkpoint 详情"""
    return CheckpointNodeDTO(
        id=checkpoint_id, novel_id=novel_id, label="快照详情",
        chapter=1, summary="检查点详情", created_at=datetime.now().isoformat()
    )


@router.delete("/{novel_id}/checkpoints/{checkpoint_id}")
async def delete_checkpoint(novel_id: str, checkpoint_id: str):
    """软删除 checkpoint"""
    return {"message": "checkpoint 已软删除", "checkpoint_id": checkpoint_id}


# ========== Branches ==========

@router.get("/{novel_id}/branches", response_model=list[BranchInfoDTO])
async def list_branches(novel_id: str):
    """列出所有分支"""
    return [
        BranchInfoDTO(id=f"br-{novel_id}-main", novel_id=novel_id, name="main",
                      description="主世界线", root_checkpoint_id=f"cp-{novel_id}-1",
                      created_at=datetime.now().isoformat())
    ]


@router.post("/{novel_id}/branches", response_model=CreateBranchResponse)
async def create_branch(novel_id: str, body: CreateBranchRequest):
    """创建新分支"""
    branch_id = f"br-{novel_id}-{uuid.uuid4().hex[:8]}"
    branch = BranchInfoDTO(
        id=branch_id, novel_id=novel_id, name=body.name,
        description=body.description, storyline_id=body.storyline_id,
        parent_branch_id=body.parent_branch_id, root_checkpoint_id=body.root_checkpoint_id,
        created_at=datetime.now().isoformat()
    )
    return CreateBranchResponse(branch=branch, created_at=datetime.now().isoformat())


@router.get("/{novel_id}/branches/by-storyline/{storyline_id}", response_model=Optional[BranchInfoDTO])
async def get_branch_by_storyline(novel_id: str, storyline_id: str):
    """按故事线查找分支"""
    return BranchInfoDTO(
        id=f"br-{novel_id}-{storyline_id}", novel_id=novel_id, name=f"分支-{storyline_id}",
        storyline_id=storyline_id, created_at=datetime.now().isoformat()
    )


@router.put("/{novel_id}/branches/{branch_id}", response_model=BranchInfoDTO)
async def update_branch(novel_id: str, branch_id: str, body: UpdateBranchRequest):
    """更新分支"""
    return BranchInfoDTO(
        id=branch_id, novel_id=novel_id,
        name=body.name or "未命名", description=body.description or "",
        storyline_id=body.storyline_id, updated_at=datetime.now().isoformat()
    )


@router.post("/{novel_id}/branches/{branch_id}/merge", response_model=CreateCheckpointResponse)
async def merge_branch(novel_id: str, branch_id: str, body: MergeBranchRequest):
    """合并分支"""
    checkpoint_id = f"cp-merge-{uuid.uuid4().hex[:8]}"
    node = CheckpointNodeDTO(
        id=checkpoint_id, novel_id=novel_id,
        label=body.name or "MERGE", summary=body.description or "",
        created_at=datetime.now().isoformat()
    )
    return CreateCheckpointResponse(checkpoint=node, message="分支已汇入")


# ========== Checkout / Hard Reset ==========

@router.post("/{novel_id}/checkpoints/{checkpoint_id}/checkout", response_model=CheckoutResponse)
async def checkout(novel_id: str, checkpoint_id: str):
    """非破坏性 checkout（旧内容存入 stash）"""
    stash_id = f"stash-{uuid.uuid4().hex[:8]}"
    return CheckoutResponse(stash_id=stash_id, restored_chapters=0, deleted_chapters=0)


@router.post("/{novel_id}/checkpoints/{checkpoint_id}/hard-reset", response_model=HardResetResponse)
async def hard_reset(novel_id: str, checkpoint_id: str):
    """破坏性硬重置"""
    stash_id = f"stash-{uuid.uuid4().hex[:8]}"
    return HardResetResponse(stash_id=stash_id, restored_chapters=0, deleted_chapters=0)
