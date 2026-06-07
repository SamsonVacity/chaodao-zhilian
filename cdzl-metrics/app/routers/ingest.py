"""
远程指标接收路由 — 接收 cdzl-metricspost 推送的指标
支持两种来源：cloud（云服务器）和 nas（NAS 本地）
"""
import time
from fastapi import APIRouter, Body

router = APIRouter()

# 分别存储 cloud 和 nas 的最近推送
_stores: dict = {
    "cloud": {"data": None, "last_push": 0, "push_count": 0},
    "nas":   {"data": None, "last_push": 0, "push_count": 0},
}


@router.post("/ingest")
async def ingest_metrics(payload: dict = Body(...)):
    """
    接收远程指标推送
    payload 必须包含 role 字段："cloud" 或 "nas"

    示例：
    {
        "role": "cloud",
        "source": "cdzl-metricspost",
        "host": "cloud-server-1",
        "cpu": {...}, "memory": {...}, "disk": {...}, "network": {...}
    }
    {
        "role": "nas",
        "source": "cdzl-metricspost",
        "host": "nas-server",
        "cpu": {...}, "memory": {...}, "disk": {...}, "network": {...},
        "databases": [...]
    }
    """
    role = payload.get("role", "cloud")
    if role not in _stores:
        return {"ok": False, "error": f"invalid role: {role}, must be 'cloud' or 'nas'"}

    if not payload.get("cpu") or not payload.get("memory"):
        return {"ok": False, "error": "missing required fields: cpu, memory"}

    store = _stores[role]
    store["data"] = {
        "cpu": payload.get("cpu", {}),
        "memory": payload.get("memory", {}),
        "disk": payload.get("disk", {}),
        "network": payload.get("network", {}),
        "databases": payload.get("databases", []),
        "docker": payload.get("docker", {}),
        "host": payload.get("host", "unknown"),
        "source": payload.get("source", "unknown"),
        "timestamp": payload.get("timestamp", time.time()),
    }
    store["last_push"] = time.time()
    store["push_count"] += 1

    return {"ok": True, "role": role, "received_at": store["last_push"]}


def _get_role_status(role: str):
    """获取指定角色的指标状态"""
    store = _stores[role]
    if store["data"] is None:
        return {
            "status": "unconfigured",
            "note": f"暂未收到 cdzl-metricspost（{role}）推送",
        }

    age = time.time() - store["last_push"]
    if age > 30:
        return {
            "status": "offline",
            "note": f"最后一次推送在 {int(age)} 秒前",
            "data": store["data"],
        }

    return {
        "status": "online",
        **store["data"],
    }


@router.get("/cloud-live")
async def cloud_live_metrics():
    """获取云服务器指标"""
    return _get_role_status("cloud")


@router.get("/nas-live")
async def nas_live_metrics():
    """获取 NAS 指标"""
    return _get_role_status("nas")
