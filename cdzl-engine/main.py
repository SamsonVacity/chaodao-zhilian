"""
cdzl-engine — PlotPilot Python 引擎微服务
提供 LLM 调用和向量操作能力
"""
import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import uvicorn

from config import PORT, LOG_LEVEL, CORS_ORIGINS

# 配置日志
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

# 创建 FastAPI 应用
app = FastAPI(
    title="cdzl-engine",
    version="1.0.0",
    description="PlotPilot Python 引擎 — LLM 调用 & 向量操作",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS 中间件
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 注册路由
from routers import llm, vector, narrative, manuscript, governance, onboarding, evolution, character, plot

app.include_router(llm.router)
app.include_router(vector.router)
app.include_router(narrative.router)
app.include_router(manuscript.router)
app.include_router(governance.router)
app.include_router(onboarding.router)
app.include_router(evolution.router)
app.include_router(character.router)
app.include_router(plot.router)


@app.get("/health")
async def root_health():
    """根路径健康检查"""
    return {
        "status": "ok",
        "service": "cdzl-engine",
        "version": "1.0.0",
        "docs": "/docs",
    }


@app.get("/")
async def root():
    """根路径"""
    return {
        "service": "cdzl-engine",
        "version": "1.0.0",
        "description": "PlotPilot Python 引擎微服务",
        "docs": "/docs",
        "endpoints": {
            "llm": "/api/v1/engine/llm",
            "vector": "/api/v1/engine/vector",
            "narrative": "/api/v1/engine/narrative",
            "manuscript": "/api/v1/engine/manuscript",
            "governance": "/api/v1/engine/governance",
            "onboarding": "/api/v1/engine/onboarding",
            "evolution": "/api/v1/engine/evolution",
            "character": "/api/v1/engine/character",
            "plot": "/api/v1/engine/plot",
        },
    }


if __name__ == "__main__":
    logger.info(f"Starting cdzl-engine on port {PORT}")
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=PORT,
        reload=False,
        log_level=LOG_LEVEL.lower(),
    )
