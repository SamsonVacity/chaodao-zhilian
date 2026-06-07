"""
远程指标接收路由 — 接收 cdzl-metricspost 推送的云端指标
"""
import time
from fastapi import APIRouter, Body
from typing import Optional

router = APIRouter()

# 存储最近一次推送的云端指标（内存缓存，不持久化）
_cloud_store: dict = {
    "data": None,
    "last_push": 0,
    "push_count": 0,
    "source": "",
}


@router.post("/ingest")
async def ingest_metrics(payload: dict = Body(...)):
    """
    接收远程指标推送
    payload 示例：
    {
        "source": "cdzl-metricspost",
        "host": "cloud-server-1",
        "cpu": {"usage": 12.3, "load1": 0.5, "load5": 0.3, "load15": 0.2, "cores": 4},
        "memory": {"total": 8589934592, "used": 4294967296, "percent": 50.0},
        "disk": {"total": 107374182400, "used": 53687091200, "percent": 50.0},
        "network": {"bytes_sent": 123456, "bytes_recv": 789012, "up_speed": 1024, "down_speed": 2048},
        "services": [...]
    }
    """
    global _cloud_store

    # 基础校验
    if not payload.get("cpu") or not payload.get("memory"):
        return {"ok": False, "error": "missing required fields: cpu, memory"}

    _cloud_store["data"] = {
        "cpu": payload.get("cpu", {}),
        "memory": payload.get("memory", {}),
        "disk": payload.get("disk", {}),
        "network": payload.get("network", {}),
        "services": payload.get("services", []),
        "host": payload.get("host", "unknown"),
        "source": payload.get("source", "unknown"),
        "timestamp": payload.get("timestamp", time.time()),
    }
    _cloud_store["last_push"] = time.time()
    _cloud_store["push_count"] += 1
    _cloud_store["source"] = payload.get("source", "unknown")

    return {"ok": True, "received_at": _cloud_store["last_push"]}


@router.get("/cloud-live")
async def cloud_live_metrics():
    """获取最近一次推送的云端指标（供 summary 和前端调用）"""
    if _cloud_store["data"] is None:
        return {
            "status": "unconfigured",
            "note": "暂未收到 cdzl-metricspost 推送",
        }

    # 超过 30 秒未推送视为离线
    age = time.time() - _cloud_store["last_push"]
    if age > 30:
        return {
            "status": "offline",
            "note": f"最后一次推送在 {int(age)} 秒前",
            "data": _cloud_store["data"],
        }

    return {
        "status": "online",
        "data": _cloud_store["data"],
        "last_push": _cloud_store["last_push"],
        "push_count": _cloud_store["push_count"],
    }
