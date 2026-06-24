"""
题材分类路由 — 内置题材树 + 开场白模式（只读）
"""
from fastapi import APIRouter, Path

router = APIRouter(prefix="/api/v1/engine/taxonomy", tags=["Taxonomy"])

_service = None


def set_taxonomy_service(svc):
    global _service
    _service = svc


@router.get("")
async def list_bundles():
    return await _service.list_bundles()


@router.get("/bundles/{bundle_id}")
async def get_bundle(bundle_id: str = Path(...)):
    return await _service.get_bundle(bundle_id)


@router.get("/opening-profiles")
async def list_opening_profiles():
    return await _service.list_opening_profiles()


@router.get("/opening-profiles/{profile_id}")
async def get_opening_profile(profile_id: str = Path(...)):
    return await _service.get_opening_profile(profile_id)
