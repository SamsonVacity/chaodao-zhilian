"""
cdzl-metrics — 超导智联服务器指标采集服务
独立运行，不影响主后端
"""
import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from app.config import PORT

# 生产默认不暴露交互文档与 openapi.json：对外公开 /docs 等于交出全部接口地图。
# 需要查阅时设 METRICS_EXPOSE_DOCS=1 重建/重启容器。
_EXPOSE_DOCS = os.getenv("METRICS_EXPOSE_DOCS", "0") == "1"

app = FastAPI(
    title="cdzl-metrics",
    version="1.0.0",
    docs_url="/docs" if _EXPOSE_DOCS else None,
    redoc_url=None,
    openapi_url="/openapi.json" if _EXPOSE_DOCS else None,
)

# CORS 配置：从环境变量读取允许的来源
_cors_origins_str = os.environ.get("CORS_ORIGINS", "")
cors_origins = [o.strip() for o in _cors_origins_str.split(",") if o.strip()] or [
    "https://cdzl.cloud",
    "http://YOUR_HOST_IP:18000",
    "http://localhost:18000",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
from app.routers import health, cloud, local, nas, summary, ingest, ssh

app.include_router(health.router)
app.include_router(cloud.router, prefix="/v1")
app.include_router(local.router, prefix="/v1")
app.include_router(nas.router, prefix="/v1")
app.include_router(summary.router, prefix="/v1")
app.include_router(ingest.router, prefix="/v1")
app.include_router(ssh.router)  # SSH 终端模块（/api/hosts, /ws/ssh）


if __name__ == "__main__":
    # 只监听回环：该服务被同机的前端 nginx（127.0.0.1:18004）反代，
    # 不需要对外暴露；对外监听会让局域网/隧道绕过网关限流直连。
    uvicorn.run("app.main:app", host="127.0.0.1", port=PORT, reload=False)
