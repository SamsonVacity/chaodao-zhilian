"""聚合摘要路由 — 一次请求获取所有指标"""
from fastapi import APIRouter
from app.collectors.system import get_cpu, get_memory, get_disk, get_network
from app.collectors.docker_collector import get_containers
from app.collectors.db_probe import probe_databases
from app.config import NAS_CONFIG

router = APIRouter()


@router.get("/summary")
async def summary():
    databases = probe_databases(NAS_CONFIG["databases"])
    storage = NAS_CONFIG["storage"]
    storage["percent"] = round(storage["used"] / storage["total"] * 100, 1) if storage["total"] > 0 else 0

    return {
        "cloud": {
            "status": "online",
            "cpu": get_cpu(),
            "memory": get_memory(),
            "disk": get_disk(),
            "network": get_network(),
            "services": get_containers(),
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
            "status": "online",
            "databases": databases,
            "storage": storage,
        },
    }
