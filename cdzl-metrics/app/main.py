"""
cdzl-metrics — 超导智联服务器指标采集服务
独立运行，不影响主后端
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from app.config import PORT

app = FastAPI(title="cdzl-metrics", version="1.0.0", docs_url="/docs")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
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
    uvicorn.run("app.main:app", host="0.0.0.0", port=PORT, reload=False)
