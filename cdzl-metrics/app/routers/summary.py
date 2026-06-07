"""聚合摘要路由 — 一次请求获取所有指标"""
from fastapi import APIRouter
from app.collectors.system import get_cpu, get_memory, get_disk, get_network
from app.collectors.docker_collector import get_containers
from app.collectors.db_probe import probe_databases
from app.config import NAS_CONFIG
import os

router = APIRouter()


@router.get("/summary")
async def summary():
    databases = probe_databases(NAS_CONFIG["databases"])

    # NAS 存储：如果配置了 NAS 主机，尝试获取真实磁盘数据
    nas_storage = None
    nas_host = os.getenv("NAS_HOST", "")
    if nas_host:
        # 远程 NAS 暂不支持，标记为未获取
        nas_storage = {"status": "unavailable"}

    return {
        "cloud": {
            "status": "unconfigured",
            "note": "暂未配置云服务器连接",
        },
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
