"""本地服务器指标路由（与 cloud 相同采集逻辑，可独立部署）"""
from fastapi import APIRouter, Depends
from app.auth import get_current_user
from app.collectors.system import get_cpu, get_memory, get_disk, get_network
from app.collectors.docker_collector import get_containers

router = APIRouter()


@router.get("/local")
async def local_metrics(user: dict = Depends(get_current_user)):
    return {
        "status": "online",
        "cpu": get_cpu(),
        "memory": get_memory(),
        "disk": get_disk(),
        "network": get_network(),
        "docker": get_containers(),
    }
