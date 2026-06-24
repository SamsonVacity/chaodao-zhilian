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
from routers import worldline, trace, context, character_scheduler, narrative_engine
from routers import evolution_router, governance_router, memory_router, narrative_router as ni_narrative_router
from routers import guardrails_router
from routers import runtime_router, blueprint_router, audit_router, world_router
from routers import autopilot_router
from routers import style_analyzer_router, chapter_review_router, foreshadow_router, tension_ecg_router
from routers import pipeline_router

app.include_router(llm.router)
app.include_router(vector.router)
app.include_router(narrative.router)
app.include_router(manuscript.router)
app.include_router(governance.router)
app.include_router(onboarding.router)
app.include_router(evolution.router)
app.include_router(character.router)
app.include_router(plot.router)
app.include_router(worldline.router)
app.include_router(trace.router)
app.include_router(context.router)
app.include_router(character_scheduler.router)
app.include_router(narrative_engine.router)
app.include_router(evolution_router.router)
app.include_router(governance_router.router)
app.include_router(memory_router.router)
app.include_router(ni_narrative_router.router)
app.include_router(guardrails_router.router)
app.include_router(runtime_router.router)
app.include_router(blueprint_router.router)
app.include_router(audit_router.router)
app.include_router(world_router.router)
app.include_router(autopilot_router.router)
app.include_router(style_analyzer_router.router)
app.include_router(chapter_review_router.router)
app.include_router(foreshadow_router.router)
app.include_router(tension_ecg_router.router)
app.include_router(pipeline_router.router)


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
            "worldline": "/api/v1/engine/worldline",
            "trace": "/api/v1/engine/trace",
            "context": "/api/v1/engine/context",
            "character_scheduler": "/api/v1/engine/character-scheduler",
            "narrative_engine": "/api/v1/engine/narrative-engine",
            "evolution_ni": "/api/v1/engine/evolution",
            "governance_ni": "/api/v1/engine/governance",
            "memory_ni": "/api/v1/engine/memory",
            "narrative_ni": "/api/v1/engine/narrative",
            "guardrails": "/api/v1/engine/guardrails",
            "runtime": "/api/v1/engine/runtime",
            "blueprint": "/api/v1/engine/blueprint",
            "audit": "/api/v1/engine/audit",
            "world": "/api/v1/engine/world",
            "autopilot": "/api/v1/engine/autopilot",
            "post_pipeline": "/api/v1/engine/post-pipeline",
            "checkpoints": "/api/v1/engine/checkpoints",
            "traces": "/api/v1/engine/traces",
            "wave_state": "/api/v1/engine/wave-state",
            "memory": "/api/v1/engine/memory",
            "style": "/api/v1/engine/style",
            "chapter_review": "/api/v1/engine/chapter-review",
            "foreshadow": "/api/v1/engine/foreshadow",
            "tension_ecg": "/api/v1/engine/tension-ecg",
            "pipeline": "/api/v1/engine/pipeline",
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
