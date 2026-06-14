"""NAS 数据库连接信息路由"""
from fastapi import APIRouter, Depends
from app.auth import get_current_user
from app.collectors.db_probe import probe_databases
from app.config import NAS_CONFIG

router = APIRouter()


@router.get("/nas")
async def nas_metrics(user: dict = Depends(get_current_user)):
    databases = probe_databases(NAS_CONFIG["databases"])
    storage = NAS_CONFIG["storage"]
    storage["percent"] = round(storage["used"] / storage["total"] * 100, 1) if storage["total"] > 0 else 0
    return {
        "status": "online",
        "databases": databases,
        "storage": storage,
    }
