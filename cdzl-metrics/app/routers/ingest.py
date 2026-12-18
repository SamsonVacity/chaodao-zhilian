"""
远程指标接收路由 — 接收 cdzl-metricspost 推送的指标
支持两种来源：cloud（云服务器）和 nas（NAS 本地）
"""
import os
import time
from fastapi import APIRouter, Body, Header, HTTPException, Depends
from typing import Optional
from app.auth import get_current_user
from app.storage import store_metrics, get_latest

router = APIRouter()

# API Key 鉴权 — 从环境变量读取，未设置则跳过鉴权（开发模式）
_API_KEY = os.getenv("METRICS_API_KEY", "")
if not _API_KEY and os.getenv("ENVIRONMENT", os.getenv("NODE_ENV", "development")) == "production":
    raise RuntimeError("METRICS_API_KEY must be configured in production")

# 内存缓存（热数据，避免每次读 DB）
_stores: dict = {
    "cloud": {"data": None, "last_push": 0, "push_count": 0},
    "nas":   {"data": None, "last_push": 0, "push_count": 0},
}

# 启动时从 DB 恢复最新数据
for _role in ("cloud", "nas"):
    _latest = get_latest(_role)
    if _latest:
        _stores[_role]["data"] = _latest["data"]
        _stores[_role]["last_push"] = _latest["timestamp"]


@router.post("/ingest")
async def ingest_metrics(payload: dict = Body(...), x_api_key: Optional[str] = Header(None)):
    """
    接收远程指标推送
    payload 必须包含 role 字段："cloud" 或 "nas"
    """
    # API Key 鉴权
    if not _API_KEY or x_api_key != _API_KEY:
        raise HTTPException(status_code=401, detail="Invalid API key")

    role = payload.get("role", "cloud")
    if role not in _stores:
        return {"ok": False, "error": f"invalid role: {role}, must be 'cloud' or 'nas'"}

    if not payload.get("cpu") or not payload.get("memory"):
        return {"ok": False, "error": "missing required fields: cpu, memory"}

    store = _stores[role]
    ts = payload.get("timestamp", time.time())
    data = {
        "cpu": payload.get("cpu", {}),
        "memory": payload.get("memory", {}),
        "disk": payload.get("disk", {}),
        "network": payload.get("network", {}),
        "databases": payload.get("databases", []),
        "docker": payload.get("docker", {}),
        "host": payload.get("host", "unknown"),
        "source": payload.get("source", "unknown"),
        "timestamp": ts,
    }
    store["data"] = data
    store["last_push"] = time.time()
    store["push_count"] += 1

    # 持久化到 SQLite
    store_metrics(role, data, ts)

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
async def cloud_live_metrics(user: dict = Depends(get_current_user)):
    """获取云服务器指标"""
    return _get_role_status("cloud")


@router.get("/nas-live")
async def nas_live_metrics(user: dict = Depends(get_current_user)):
    """获取 NAS 指标"""
    return _get_role_status("nas")
