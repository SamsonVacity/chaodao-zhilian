"""聚合摘要路由 — local 自采 + cloud/nas 走 ingest 推送"""
from fastapi import APIRouter, Depends
from app.auth import get_current_user
from app.collectors.system import get_cpu, get_memory, get_disk, get_network
from app.collectors.docker_collector import get_containers
from app.routers.ingest import _get_role_status

router = APIRouter()


@router.get("/summary")
async def summary(user: dict = Depends(get_current_user)):
    return {
        # 本机自采
        "local": {
            "status": "online",
            "cpu": get_cpu(),
            "memory": get_memory(),
            "disk": get_disk(),
            "network": get_network(),
            "docker": get_containers(),
        },
        # 远程推送
        "cloud": _get_role_status("cloud"),
        "nas": _get_role_status("nas"),
    }
