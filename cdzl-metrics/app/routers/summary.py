"""聚合摘要路由 — 一次请求获取所有指标（全部来自 ingest 推送）"""
from fastapi import APIRouter
from app.routers.ingest import _get_role_status

router = APIRouter()


@router.get("/summary")
async def summary():
    """
    聚合摘要：cloud + nas 全部从 ingest 内存读取
    cdzl-metrics 自己不做任何采集，只做数据汇聚
    """
    return {
        "cloud": _get_role_status("cloud"),
        "nas": _get_role_status("nas"),
    }
