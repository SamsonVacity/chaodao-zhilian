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
from routers import pipeline_router, novels_router, planning_router, bible_router, knowledge_router, generation_router
from routers import workflows_router, macro_refactor_router, voice_router, sandbox_router, analyst_router, structure_router
from routers import chapters_router, checkpoint_router, antiai_router, props_router, reader_router
from routers import chronicles_router, codex_router, confluence_router, snapshot_router, chapter_element_router, taxonomy_router, workbench_router
from routers import theme_router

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
app.include_router(novels_router.router)
app.include_router(planning_router.router)
app.include_router(bible_router.router)
app.include_router(knowledge_router.router)
app.include_router(generation_router.router)
app.include_router(workflows_router.router)
app.include_router(macro_refactor_router.router)
app.include_router(voice_router.router)
app.include_router(sandbox_router.router)
app.include_router(analyst_router.router)
app.include_router(structure_router.router)
app.include_router(chapters_router.router)
app.include_router(checkpoint_router.router)
app.include_router(antiai_router.router)
app.include_router(props_router.router)
app.include_router(reader_router.router)
app.include_router(chronicles_router.router)
app.include_router(codex_router.router)
app.include_router(confluence_router.router)
app.include_router(snapshot_router.router)
app.include_router(chapter_element_router.router)
app.include_router(taxonomy_router.router)
app.include_router(workbench_router.router)
app.include_router(theme_router.router)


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
            "novels": "/api/v1/engine/novels",
            "planning": "/api/v1/engine/planning",
            "bible": "/api/v1/engine/bible",
            "knowledge": "/api/v1/engine/knowledge",
            "generation": "/api/v1/engine/generation",
            "workflows": "/api/v1/engine/workflows",
            "macro_refactor": "/api/v1/engine/macro-refactor",
            "voice": "/api/v1/engine/voice",
            "sandbox": "/api/v1/engine/sandbox",
            "analyst": "/api/v1/engine/analyst",
            "structure": "/api/v1/engine/structure",
            "chapters": "/api/v1/engine/chapters",
            "checkpoints": "/api/v1/engine/checkpoints",
            "anti-ai": "/api/v1/engine/anti-ai",
            "props": "/api/v1/engine/props",
            "reader": "/api/v1/engine/reader",
            "chronicles": "/api/v1/engine/chronicles",
            "codex": "/api/v1/engine/codex",
            "confluence": "/api/v1/engine/confluence",
            "snapshots": "/api/v1/engine/snapshots",
            "chapter-elements": "/api/v1/engine/chapter-elements",
            "taxonomy": "/api/v1/engine/taxonomy",
            "workbench": "/api/v1/engine/workbench",
            "themes": "/api/v1/engine/themes",
        },
    }


# ============================================================================
# 初始化 Prompt 模板注册表（Phase 8）
# ============================================================================
import os as _os
from prompts.registry import registry as _prompt_registry

_prompts_dir = _os.path.join(_os.path.dirname(__file__), "prompts")
_prompt_count = _prompt_registry.load_from_directory(_prompts_dir)
logger.info(f"Prompt registry initialized: {_prompt_count} templates loaded from {_prompts_dir}")

# 初始化题材 Agent 注册表（Phase 8）
from services.theme_service import theme_service as _theme_service
logger.info(f"Theme registry initialized: {_theme_service.stats()['total_themes']} themes registered")

# ============================================================================
# 初始化 P3 服务 & 注入到路由
# ============================================================================

from services.llm_service import LLMService
from services.planning_service import PlanningService
from services.novels_service import NovelsService
from services.bible_service import BibleService
from services.knowledge_service import KnowledgeService
from services.generation_service import GenerationService

_llm_service = LLMService()
_planning_service = PlanningService(_llm_service)
_novels_service = NovelsService()
_bible_service = BibleService()
_knowledge_service = KnowledgeService()
_generation_service = GenerationService(_llm_service)

planning_router.set_planning_service(_planning_service)
novels_router.set_novels_service(_novels_service)
bible_router.set_bible_service(_bible_service)
knowledge_router.set_knowledge_service(_knowledge_service)
generation_router.set_generation_service(_generation_service)

logger.info("P3 services initialized: novels, planning, bible, knowledge, generation")

# ============================================================================
# 初始化 P4 服务 & 注入到路由
# ============================================================================

from services.workflows_service import WorkflowsService
from services.macro_refactor_service import MacroRefactorService
from services.voice_service import VoiceService
from services.sandbox_service import SandboxService
from services.analyst_service import AnalystService
from services.structure_service import StructureService

_workflows_service = WorkflowsService()
_macro_refactor_service = MacroRefactorService()
_voice_service = VoiceService()
_sandbox_service = SandboxService()
_analyst_service = AnalystService()
_structure_service = StructureService()

workflows_router.set_workflows_service(_workflows_service)
macro_refactor_router.set_macro_refactor_service(_macro_refactor_service)
voice_router.set_voice_service(_voice_service)
sandbox_router.set_sandbox_service(_sandbox_service)
analyst_router.set_analyst_service(_analyst_service)
structure_router.set_structure_service(_structure_service)

logger.info("P4 services initialized: workflows, macro-refactor, voice, sandbox, analyst, structure")

# ============================================================================
# 初始化 P5 服务 & 注入到路由
# ============================================================================

from services.chapters_service import ChaptersService
from services.checkpoint_service import CheckpointService
from services.antiai_service import AntiAiService
from services.props_service import PropsService
from services.reader_service import ReaderService
from services.chronicles_service import ChroniclesService
from services.codex_service import CodexService
from services.confluence_service import ConfluenceService
from services.snapshot_service import SnapshotService
from services.chapter_element_service import ChapterElementService
from services.taxonomy_service import TaxonomyService
from services.workbench_service import WorkbenchService

_chapters_service = ChaptersService()
_checkpoint_service = CheckpointService()
_antiai_service = AntiAiService()
_props_service = PropsService()
_reader_service = ReaderService()
_chronicles_service = ChroniclesService()
_codex_service = CodexService()
_confluence_service = ConfluenceService()
_snapshot_service = SnapshotService()
_chapter_element_service = ChapterElementService()
_taxonomy_service = TaxonomyService()
_workbench_service = WorkbenchService()

chapters_router.set_chapters_service(_chapters_service)
checkpoint_router.set_checkpoint_service(_checkpoint_service)
antiai_router.set_antiai_service(_antiai_service)
props_router.set_props_service(_props_service)
reader_router.set_reader_service(_reader_service)
chronicles_router.set_chronicles_service(_chronicles_service)
codex_router.set_codex_service(_codex_service)
confluence_router.set_confluence_service(_confluence_service)
snapshot_router.set_snapshot_service(_snapshot_service)
chapter_element_router.set_chapter_element_service(_chapter_element_service)
taxonomy_router.set_taxonomy_service(_taxonomy_service)
workbench_router.set_workbench_service(_workbench_service)

logger.info("P5 services initialized: chapters, checkpoint, anti-ai, props, reader, chronicles, codex, confluence, snapshot, chapter-element, taxonomy, workbench")


if __name__ == "__main__":
    logger.info(f"Starting cdzl-engine on port {PORT}")
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=PORT,
        reload=False,
        log_level=LOG_LEVEL.lower(),
    )
