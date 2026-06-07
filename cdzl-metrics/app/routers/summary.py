"""聚合摘要路由 — 一次请求获取所有指标"""
from fastapi import APIRouter
from app.collectors.system import get_cpu, get_memory, get_disk, get_network
from app.collectors.docker_collector import get_containers
from app.collectors.db_probe import probe_databases
from app.config import NAS_CONFIG
import os
import time

router = APIRouter()

# 导入 cloud-live 数据（从 ingest 模块的内存存储读取）
from app.routers.ingest import _cloud_store


def _get_cloud_status():
    """从 ingest 模块获取云端指标状态"""
    if _cloud_store["data"] is None:
        return {
            "status": "unconfigured",
            "note": "暂未收到 cdzl-metricspost 推送",
        }

    age = time.time() - _cloud_store["last_push"]
    if age > 30:
        return {
            "status": "offline",
            "note": f"最后一次推送在 {int(age)} 秒前",
            "data": _cloud_store["data"],
        }

    return {
        "status": "online",
        **_cloud_store["data"],
    }


@router.get("/summary")
async def summary():
    databases = probe_databases(NAS_CONFIG["databases"])

    # NAS 存储：如果配置了 NAS 主机，尝试获取真实磁盘数据
    nas_storage = None
    nas_host = os.getenv("NAS_HOST", "")
    if nas_host:
        nas_storage = {"status": "unavailable"}

    return {
        "cloud": _get_cloud_status(),
        "local": {
            "status": "online",
            "cpu": get_cpu(),
            "memory": get_memory(),
            "disk": get_disk(),
            "network": get_network(),
            "docker": get_containers(),
        },
        "nas": {
            "status": "online" if any(d["status"] == "connected" for d in databases) else "offline",
            "databases": databases,
            "storage": nas_storage,
        },
    }
