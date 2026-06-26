"""依赖注入配置

提供 FastAPI 依赖注入函数，用于创建服务和仓储实例。

多用户改造：当 DATABASE_URL 环境变量存在时，优先使用 PostgreSQL 仓储；
否则回退到 SQLite（单用户模式）。
"""
import os
import logging
from pathlib import Path
from functools import lru_cache
from typing import TYPE_CHECKING, Optional, Dict, Any

import jwt
from fastapi import Depends, Header, HTTPException, status

from domain.ai.services.llm_service import LLMService

if TYPE_CHECKING:
    from application.engine.services.scene_director_service import SceneDirectorService

from application.paths import DATA_DIR
from infrastructure.persistence.storage.file_storage import FileStorage
from infrastructure.persistence.database.connection import get_database
from infrastructure.persistence.database.sqlite_novel_repository import SqliteNovelRepository
from infrastructure.persistence.database.sqlite_chapter_repository import SqliteChapterRepository
from infrastructure.persistence.database.sqlite_knowledge_repository import SqliteKnowledgeRepository
from infrastructure.persistence.database.sqlite_bible_repository import SqliteBibleRepository
from infrastructure.persistence.database.sqlite_storyline_repository import SqliteStorylineRepository
from infrastructure.persistence.database.sqlite_plot_arc_repository import SqlitePlotArcRepository
from infrastructure.persistence.database.sqlite_voice_vault_repository import SqliteVoiceVaultRepository
from infrastructure.persistence.database.sqlite_voice_fingerprint_repository import SQLiteVoiceFingerprintRepository
from infrastructure.persistence.database.story_node_repository import StoryNodeRepository
from infrastructure.persistence.database.sqlite_cast_repository import SqliteCastRepository
from infrastructure.persistence.database.sqlite_foreshadowing_repository import SqliteForeshadowingRepository
from infrastructure.persistence.database.sqlite_timeline_repository import SqliteTimelineRepository
from infrastructure.persistence.database.sqlite_confluence_point_repository import SqliteConfluencePointRepository
from infrastructure.ai.config.settings import Settings
from infrastructure.ai.provider_factory import DynamicLLMService, LLMProviderFactory
from application.ai.llm_control_service import LLMControlService

from application.core.services.novel_service import NovelService
from application.core.services.chapter_service import ChapterService
from application.world.services.bible_service import BibleService
from application.world.services.cast_service import CastService
from application.world.services.knowledge_service import KnowledgeService
from application.analyst.services.voice_sample_service import VoiceSampleService
from application.analyst.services.voice_fingerprint_service import VoiceFingerprintService
from application.analyst.services.voice_drift_service import VoiceDriftService
from application.engine.services.context_builder import ContextBuilder
from application.world.services.auto_bible_generator import AutoBibleGenerator
from application.world.services.auto_knowledge_generator import AutoKnowledgeGenerator
from application.analyst.services.state_extractor import StateExtractor
from application.analyst.services.state_updater import StateUpdater
from application.workflows.auto_novel_generation_workflow import AutoNovelGenerationWorkflow
from application.engine.services.hosted_write_service import HostedWriteService
from domain.novel.services.consistency_checker import ConsistencyChecker
from domain.novel.services.storyline_manager import StorylineManager
from domain.bible.services.relationship_engine import RelationshipEngine
from domain.ai.services.vector_store import VectorStore
from interfaces.api.container import get_container
from interfaces.api.settings import get_backend_settings

if TYPE_CHECKING:
    from application.analyst.services.narrative_entity_state_service import NarrativeEntityStateService


logger = logging.getLogger(__name__)

# 全局存储实例
_storage = None


# ════════════════════════════════════════════════════════════════════════════
# 多用户改造：JWT 鉴权依赖（复用超导智联 JWT，只验不签）
# ════════════════════════════════════════════════════════════════════════════

# 超导智联 JWT 密钥与算法（从环境变量读取，与 cdzl-backend 共享同一密钥）
_JWT_SECRET = os.environ.get("JWT_SECRET", "")
_JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")

# 允许的角色值（与超导智联 cdzl-backend 的 role 枚举对齐）
_ADMIN_ROLES = {"admin", "maintainer", "superadmin"}


async def get_current_user(
    authorization: str = Header(..., alias="Authorization"),
) -> Dict[str, Any]:
    """从 JWT 提取完整用户信息（id + role + username）

    复用超导智联签发的 JWT，PlotPilot 只验不签。

    Args:
        authorization: HTTP Authorization 头，格式 "Bearer <token>"

    Returns:
        用户信息字典：
        {
            "id": "user-uuid",          # 超导智联 JWT sub 字段
            "username": "zhangsan",
            "role": "admin" | "user",   # 角色
            "role_id": "uuid-or-null",
        }

    Raises:
        HTTPException 401: 缺少 Authorization 头、token 格式错误、token 过期/无效
    """
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="缺少 Authorization 头",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 提取 token（支持 "Bearer xxx" 和 "xxx" 两种格式）
    token = authorization
    if token.lower().startswith("bearer "):
        token = token[7:]
    token = token.strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token 为空",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not _JWT_SECRET:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="JWT_SECRET 未配置，无法验证 token",
        )

    try:
        payload = jwt.decode(token, _JWT_SECRET, algorithms=[_JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token 已过期",
            headers={"WWW-Authenticate": "Bearer"},
        )
    except jwt.InvalidTokenError as e:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Token 无效: {e}",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 提取用户信息（sub 为用户 ID，超导智联标准字段）
    user_id = payload.get("sub") or payload.get("user_id") or ""
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token 中缺少用户 ID (sub)",
        )

    return {
        "id": str(user_id),
        "username": payload.get("username", ""),
        "role": payload.get("role", "user"),
        "role_id": payload.get("roleId") or payload.get("role_id"),
    }


async def get_current_user_id(
    authorization: str = Header(..., alias="Authorization"),
) -> str:
    """从 JWT 仅提取用户 ID（轻量版，用于只需 user_id 的场景）

    Returns:
        用户 ID 字符串

    Raises:
        HTTPException 401: 同 get_current_user
    """
    user = await get_current_user(authorization)
    return user["id"]


async def require_admin(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    """管理员专属依赖（非 admin/maintainer/superadmin 直接 403）

    FastAPI 会先解析 get_current_user（通过 Depends 声明依赖链），
    然后检查角色。

    用法:
        @router.get("/admin/llm-configs")
        async def list_llm_configs(
            user = Depends(require_admin),
            ...
        ):
            ...
    """
    if user.get("role") not in _ADMIN_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="需要管理员权限",
        )
    return user


def _resolve_user_filter(user: Dict[str, Any]) -> Optional[str]:
    """根据用户角色解析数据过滤参数

    管理员（admin/maintainer/superadmin）→ 返回 None（看全部）
    普通用户 → 返回 user_id（只看自己的）

    用法:
        @router.get("/novels")
        async def list_novels(
            user = Depends(get_current_user),
            service = Depends(get_novel_service),
        ):
            user_filter = _resolve_user_filter(user)
            return service.list_novels(user_filter)
    """
    if user.get("role") in _ADMIN_ROLES:
        return None
    return user["id"]


async def verify_novel_ownership(
    novel_id: str,
    user: Dict[str, Any],
    novel_service=None,
) -> None:
    """验证小说所有权（用于非管理员访问特定小说时）

    管理员直接放行；普通用户需验证 novel 是否属于自己。

    Args:
        novel_id: 小说 ID
        user: 用户信息字典（来自 get_current_user）
        novel_service: NovelService 实例（用于查询小说归属）

    Raises:
        HTTPException 404: 小说不存在或不属于该用户
    """
    if user.get("role") in _ADMIN_ROLES:
        return  # 管理员放行

    if novel_service is None:
        novel_service = get_novel_service()

    novel = novel_service.get_novel(novel_id, user["id"])
    if novel is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"小说不存在或无权访问: {novel_id}",
        )


# 类型别名，供路由参数标注使用
CurrentUser = Dict[str, Any]


def _anthropic_api_key() -> Optional[str]:
    """优先 ANTHROPIC_API_KEY，否则 ANTHROPIC_AUTH_TOKEN（与部分代理/IDE 配置命名一致）。"""
    llm_settings = get_backend_settings().llm
    return llm_settings.anthropic_api_key or llm_settings.anthropic_auth_token or None


def _anthropic_base_url() -> Optional[str]:
    return get_backend_settings().llm.anthropic_base_url or None


def _anthropic_settings(require_key: bool = True) -> Optional[Settings]:
    """构建 Anthropic Settings；require_key=False 时无密钥返回 None。"""
    key = _anthropic_api_key()
    if not key:
        if require_key:
            raise ValueError(
                "Set ANTHROPIC_API_KEY or ANTHROPIC_AUTH_TOKEN (optional: ANTHROPIC_BASE_URL)"
            )
        return None
    return Settings(
        api_key=key,
        base_url=_anthropic_base_url(),
        default_model=get_backend_settings().llm.writing_model,
    )


def _openai_api_key() -> Optional[str]:
    return get_backend_settings().llm.openai_api_key or None


def _openai_base_url() -> Optional[str]:
    return get_backend_settings().llm.openai_base_url or None


def _openai_settings(require_key: bool = True) -> Optional[Settings]:
    """构建 OpenAI Settings；require_key=False 时无密钥返回 None。"""
    key = _openai_api_key()
    if not key:
        if require_key:
            raise ValueError(
                "Set OPENAI_API_KEY (optional: OPENAI_BASE_URL)"
            )
        return None
    return Settings(
        api_key=key,
        base_url=_openai_base_url(),
        default_model=(
            get_backend_settings().llm.writing_model
            or get_backend_settings().llm.ark_model
        ),
    )


@lru_cache
def get_llm_control_service() -> LLMControlService:
    return get_container().get_llm_control_service()


@lru_cache
def get_llm_provider_factory() -> LLMProviderFactory:
    return get_container().get_llm_provider_factory()


def llm_runtime_is_mock(llm_service: Optional[LLMService] = None) -> bool:
    runtime = get_llm_control_service().get_runtime_summary()
    return runtime.using_mock


def get_storage() -> FileStorage:
    """获取存储后端实例

    Returns:
        FileStorage 实例
    """
    global _storage
    _storage = get_container().get_storage()
    return _storage


# ════════════════════════════════════════════════════════════════════════════
# 多用户改造：数据库引擎选择
# ════════════════════════════════════════════════════════════════════════════

def _use_pg() -> bool:
    """是否启用 PostgreSQL（多用户模式）

    通过环境变量 DATABASE_URL 控制。
    当 DATABASE_URL 存在时启用 PG，否则使用 SQLite。
    """
    return bool(os.environ.get("DATABASE_URL"))


# PG 仓储（延迟导入，避免未配置时加载 asyncpg）
_PG_REPOS_LOADED = False
_pg_novel_repo = None
_pg_chapter_repo = None
_pg_bible_repo = None
_pg_knowledge_repo = None
_pg_storyline_repo = None
_pg_plot_arc_repo = None
_pg_foreshadowing_repo = None
_pg_story_node_repo = None
_pg_voice_vault_repo = None
_pg_voice_fingerprint_repo = None
_pg_timeline_repo = None
_pg_beat_sheet_repo = None
_pg_confluence_point_repo = None
_pg_cast_repo = None
_pg_character_state_repo = None
_pg_narrative_debt_repo = None
_pg_chapter_element_repo = None
_pg_chapter_scene_repo = None
_pg_unified_character_repo = None
_pg_unified_prop_repo = None
_pg_evolution_repo = None
_pg_prop_event_repo = None
_pg_narrative_event_repo = None
_pg_triple_repo = None
_pg_worldbuilding_repo = None
_pg_causal_edge_repo = None
_pg_memory_repo = None


def _ensure_pg_repos():
    """延迟初始化 PG 仓储单例"""
    global _PG_REPOS_LOADED
    global _pg_novel_repo, _pg_chapter_repo, _pg_bible_repo, _pg_knowledge_repo
    global _pg_storyline_repo, _pg_plot_arc_repo, _pg_foreshadowing_repo
    global _pg_story_node_repo, _pg_voice_vault_repo, _pg_voice_fingerprint_repo
    global _pg_timeline_repo, _pg_beat_sheet_repo, _pg_confluence_point_repo
    global _pg_cast_repo, _pg_character_state_repo, _pg_narrative_debt_repo
    global _pg_chapter_element_repo, _pg_chapter_scene_repo
    global _pg_unified_character_repo, _pg_unified_prop_repo
    global _pg_evolution_repo, _pg_prop_event_repo, _pg_narrative_event_repo
    global _pg_triple_repo, _pg_worldbuilding_repo, _pg_causal_edge_repo, _pg_memory_repo
    if _PG_REPOS_LOADED:
        return
    if not _use_pg():
        _PG_REPOS_LOADED = True
        return
    try:
        from infrastructure.persistence.database.pg_novel_repository import PgNovelRepository
        from infrastructure.persistence.database.pg_chapter_repository import PgChapterRepository
        _pg_novel_repo = PgNovelRepository()
        _pg_chapter_repo = PgChapterRepository()
        logger.info("PG 仓储已初始化 (Novel + Chapter)")
    except Exception as e:
        logger.warning("PG 仓储初始化失败，回退 SQLite: %s", e)

    try:
        from infrastructure.persistence.database.pg_bible_repository import PgBibleRepository
        _pg_bible_repo = PgBibleRepository()
        logger.info("PG 仓储已初始化 (Bible)")
    except Exception as e:
        logger.debug("PG Bible 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_knowledge_repository import PgKnowledgeRepository
        _pg_knowledge_repo = PgKnowledgeRepository()
        logger.info("PG 仓储已初始化 (Knowledge)")
    except Exception as e:
        logger.debug("PG Knowledge 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_storyline_repository import PgStorylineRepository
        _pg_storyline_repo = PgStorylineRepository()
        logger.info("PG 仓储已初始化 (Storyline)")
    except Exception as e:
        logger.debug("PG Storyline 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_plot_arc_repository import PgPlotArcRepository
        _pg_plot_arc_repo = PgPlotArcRepository()
        logger.info("PG 仓储已初始化 (PlotArc)")
    except Exception as e:
        logger.debug("PG PlotArc 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_foreshadowing_repository import PgForeshadowingRepository
        _pg_foreshadowing_repo = PgForeshadowingRepository()
        logger.info("PG 仓储已初始化 (Foreshadowing)")
    except Exception as e:
        logger.debug("PG Foreshadowing 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_story_node_repository import PgStoryNodeRepository
        _pg_story_node_repo = PgStoryNodeRepository()
        logger.info("PG 仓储已初始化 (StoryNode)")
    except Exception as e:
        logger.debug("PG StoryNode 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_voice_vault_repository import PgVoiceVaultRepository
        _pg_voice_vault_repo = PgVoiceVaultRepository()
        logger.info("PG 仓储已初始化 (VoiceVault)")
    except Exception as e:
        logger.debug("PG VoiceVault 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_voice_fingerprint_repository import PgVoiceFingerprintRepository
        _pg_voice_fingerprint_repo = PgVoiceFingerprintRepository()
        logger.info("PG 仓储已初始化 (VoiceFingerprint)")
    except Exception as e:
        logger.debug("PG VoiceFingerprint 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_timeline_repository import PgTimelineRepository
        _pg_timeline_repo = PgTimelineRepository()
        logger.info("PG 仓储已初始化 (Timeline)")
    except Exception as e:
        logger.debug("PG Timeline 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_beat_sheet_repository import PgBeatSheetRepository
        _pg_beat_sheet_repo = PgBeatSheetRepository()
        logger.info("PG 仓储已初始化 (BeatSheet)")
    except Exception as e:
        logger.debug("PG BeatSheet 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_confluence_point_repository import PgConfluencePointRepository
        _pg_confluence_point_repo = PgConfluencePointRepository()
        logger.info("PG 仓储已初始化 (ConfluencePoint)")
    except Exception as e:
        logger.debug("PG ConfluencePoint 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_cast_repository import PgCastRepository
        _pg_cast_repo = PgCastRepository()
        logger.info("PG 仓储已初始化 (Cast)")
    except Exception as e:
        logger.debug("PG Cast 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_character_state_repository import PgCharacterStateRepository
        _pg_character_state_repo = PgCharacterStateRepository()
        logger.info("PG 仓储已初始化 (CharacterState)")
    except Exception as e:
        logger.debug("PG CharacterState 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_narrative_debt_repository import PgNarrativeDebtRepository
        _pg_narrative_debt_repo = PgNarrativeDebtRepository()
        logger.info("PG 仓储已初始化 (NarrativeDebt)")
    except Exception as e:
        logger.debug("PG NarrativeDebt 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_chapter_element_repository import PgChapterElementRepository
        _pg_chapter_element_repo = PgChapterElementRepository()
        logger.info("PG 仓储已初始化 (ChapterElement)")
    except Exception as e:
        logger.debug("PG ChapterElement 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_chapter_scene_repository import PgChapterSceneRepository
        _pg_chapter_scene_repo = PgChapterSceneRepository()
        logger.info("PG 仓储已初始化 (ChapterScene)")
    except Exception as e:
        logger.debug("PG ChapterScene 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_unified_character_repository import PgUnifiedCharacterRepository
        _pg_unified_character_repo = PgUnifiedCharacterRepository()
        logger.info("PG 仓储已初始化 (UnifiedCharacter)")
    except Exception as e:
        logger.debug("PG UnifiedCharacter 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_unified_prop_repository import PgUnifiedPropRepository
        _pg_unified_prop_repo = PgUnifiedPropRepository()
        logger.info("PG 仓储已初始化 (UnifiedProp)")
    except Exception as e:
        logger.debug("PG UnifiedProp 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_evolution_repository import PgEvolutionRepository
        _pg_evolution_repo = PgEvolutionRepository()
        logger.info("PG 仓储已初始化 (Evolution)")
    except Exception as e:
        logger.debug("PG Evolution 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_prop_event_repository import PgPropEventRepository
        _pg_prop_event_repo = PgPropEventRepository()
        logger.info("PG 仓储已初始化 (PropEvent)")
    except Exception as e:
        logger.debug("PG PropEvent 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_narrative_event_repository import PgNarrativeEventRepository
        _pg_narrative_event_repo = PgNarrativeEventRepository()
        logger.info("PG 仓储已初始化 (NarrativeEvent)")
    except Exception as e:
        logger.debug("PG NarrativeEvent 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_triple_repository import PgTripleRepository
        _pg_triple_repo = PgTripleRepository()
        logger.info("PG 仓储已初始化 (Triple)")
    except Exception as e:
        logger.debug("PG Triple 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_worldbuilding_repository import PgWorldbuildingRepository
        _pg_worldbuilding_repo = PgWorldbuildingRepository()
        logger.info("PG 仓储已初始化 (Worldbuilding)")
    except Exception as e:
        logger.debug("PG Worldbuilding 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_causal_edge_repository import PgCausalEdgeRepository
        _pg_causal_edge_repo = PgCausalEdgeRepository()
        logger.info("PG 仓储已初始化 (CausalEdge)")
    except Exception as e:
        logger.debug("PG CausalEdge 仓储尚未实现: %s", e)

    try:
        from infrastructure.persistence.database.pg_memory_repository import PgNarrativeMemoryRepository
        _pg_memory_repo = PgNarrativeMemoryRepository()
        logger.info("PG 仓储已初始化 (NarrativeMemory)")
    except Exception as e:
        logger.debug("PG NarrativeMemory 仓储尚未实现: %s", e)

    _PG_REPOS_LOADED = True


# Repository 依赖
def get_novel_repository():
    """获取 Novel 仓储（PG 优先，SQLite 回退）

    Returns:
        PgNovelRepository 或 SqliteNovelRepository 实例
    """
    if _use_pg():
        _ensure_pg_repos()
        if _pg_novel_repo is not None:
            return _pg_novel_repo
    return SqliteNovelRepository(get_database())


def get_chapter_repository():
    """获取 Chapter 仓储（PG 优先，SQLite 回退）

    Returns:
        PgChapterRepository 或 SqliteChapterRepository 实例
    """
    if _use_pg():
        _ensure_pg_repos()
        if _pg_chapter_repo is not None:
            return _pg_chapter_repo
    return SqliteChapterRepository(get_database())


def get_chapter_element_repository():
    """获取章节元素仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_chapter_element_repo is not None:
            return _pg_chapter_element_repo
    from infrastructure.persistence.database.chapter_element_repository import ChapterElementRepository
    from application.paths import get_db_path
    return ChapterElementRepository(get_db_path())


def get_chapter_scene_repository():
    """获取章节场景仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_chapter_scene_repo is not None:
            return _pg_chapter_scene_repo
    from application.paths import get_db_path
    from infrastructure.persistence.database.chapter_scene_repository import (
        ChapterSceneRepository,
    )
    return ChapterSceneRepository(get_db_path())


def get_character_state_repository():
    """获取人物状态仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_character_state_repo is not None:
            return _pg_character_state_repo
    from infrastructure.persistence.database.sqlite_character_state_repository import SqliteCharacterStateRepository
    return SqliteCharacterStateRepository(get_database())


def get_narrative_debt_repository():
    """获取叙事债务仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_narrative_debt_repo is not None:
            return _pg_narrative_debt_repo
    from infrastructure.persistence.database.sqlite_narrative_debt_repository import SqliteNarrativeDebtRepository
    return SqliteNarrativeDebtRepository(get_database())


def get_narrative_event_repository():
    """获取叙事事件仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_narrative_event_repo is not None:
            return _pg_narrative_event_repo
    from infrastructure.persistence.database.sqlite_narrative_event_repository import SqliteNarrativeEventRepository
    return SqliteNarrativeEventRepository(get_database())


def get_triple_repository():
    """获取三元组仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_triple_repo is not None:
            return _pg_triple_repo
    from infrastructure.persistence.database.triple_repository import TripleRepository
    return TripleRepository()


def get_worldbuilding_repository():
    """获取世界观仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_worldbuilding_repo is not None:
            return _pg_worldbuilding_repo
    from application.paths import get_db_path
    from infrastructure.persistence.database.worldbuilding_repository import WorldbuildingRepository
    return WorldbuildingRepository(get_db_path())


def get_causal_edge_repository():
    """获取因果边仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_causal_edge_repo is not None:
            return _pg_causal_edge_repo
    from infrastructure.persistence.database.sqlite_causal_edge_repository import SqliteCausalEdgeRepository
    return SqliteCausalEdgeRepository(get_database())


def get_narrative_memory_repository():
    """获取叙事记忆仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_memory_repo is not None:
            return _pg_memory_repo
    from infrastructure.persistence.database.sqlite_memory_repository import SqliteNarrativeMemoryRepository
    return SqliteNarrativeMemoryRepository(get_database())


def get_character_narrative_kernel():
    """获取角色叙事内核（统一选角、上下文锁、章后对账与角色 read model）。"""
    from application.character.services.character_narrative_kernel import CharacterNarrativeKernel

    return CharacterNarrativeKernel(
        bible_service=get_bible_service(),
        bible_repository=get_bible_repository(),
        chapter_element_repository=get_chapter_element_repository(),
        story_node_repository=get_story_node_repository(),
        triple_repository=get_triple_repository(),
        character_state_repository=get_character_state_repository(),
        debt_repository=get_narrative_debt_repository(),
        unified_character_repository=get_unified_character_repository(),
    )


def get_narrative_memory_service():
    """获取统一叙事记忆服务。"""
    from application.memory.services.narrative_memory_service import NarrativeMemoryService

    return NarrativeMemoryService(get_narrative_memory_repository())


def get_character_projection_service():
    """获取角色记忆投影服务。"""
    from application.memory.services.character_projection_service import CharacterProjectionService

    return CharacterProjectionService(
        memory_service=get_narrative_memory_service(),
        unified_character_repository=get_unified_character_repository(),
        character_state_repository=get_character_state_repository(),
        triple_repository=get_triple_repository(),
        debt_repository=get_narrative_debt_repository(),
    )


def get_unified_character_repository():
    """获取统一角色仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_unified_character_repo is not None:
            return _pg_unified_character_repo
    from infrastructure.persistence.database.unified_character_repository import SqliteUnifiedCharacterRepository
    return SqliteUnifiedCharacterRepository(get_database())


def get_bible_repository():
    """获取 Bible 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_bible_repo is not None:
            return _pg_bible_repo
    return SqliteBibleRepository(get_database())


def get_cast_repository():
    """获取 Cast 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_cast_repo is not None:
            return _pg_cast_repo
    return SqliteCastRepository(get_database())


def get_knowledge_repository():
    """获取 Knowledge 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_knowledge_repo is not None:
            return _pg_knowledge_repo
    return SqliteKnowledgeRepository(get_database())


# TODO(PG 多用户改造): 以下仓储待实现 PG 版本，当前仅 SQLite
# 已实现(27+): novel, chapter, bible, knowledge, storyline, plot_arc, story_node,
#             foreshadowing, voice_vault, voice_fingerprint, timeline, beat_sheet,
#             confluence_point, cast, character_state, narrative_debt,
#             chapter_element, chapter_scene, unified_character, unified_prop,
#             evolution, prop_event, narrative_event,
#             triple, worldbuilding, causal_edge, narrative_memory
# ✅ 所有业务仓储 PG 版本已全部实现！

def get_storyline_repository():
    """获取 Storyline 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_storyline_repo is not None:
            return _pg_storyline_repo
    return SqliteStorylineRepository(get_database())


def get_plot_arc_repository():
    """获取 PlotArc 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_plot_arc_repo is not None:
            return _pg_plot_arc_repo
    return SqlitePlotArcRepository(get_database())


def get_foreshadowing_repository():
    """伏笔与潜台词账本仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_foreshadowing_repo is not None:
            return _pg_foreshadowing_repo
    return SqliteForeshadowingRepository(get_database())


def get_snapshot_service():
    """语义快照服务（novel_snapshots；用于编年史 BFF 与回滚）。"""
    from application.snapshot.services.snapshot_service import SnapshotService

    return SnapshotService(
        get_database(),
        get_chapter_repository(),
        get_foreshadowing_repository(),
    )


def get_timeline_repository():
    """获取时间线仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_timeline_repo is not None:
            return _pg_timeline_repo
    return SqliteTimelineRepository(get_database())


def get_beat_sheet_repository():
    """获取节拍表仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_beat_sheet_repo is not None:
            return _pg_beat_sheet_repo
    from infrastructure.persistence.database.sqlite_beat_sheet_repository import SqliteBeatSheetRepository
    return SqliteBeatSheetRepository(get_database())


@lru_cache(maxsize=None)
def get_confluence_point_repository():
    """汇聚点仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_confluence_point_repo is not None:
            return _pg_confluence_point_repo
    return SqliteConfluencePointRepository(get_database())


def get_story_node_repository():
    """获取 StoryNode 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_story_node_repo is not None:
            return _pg_story_node_repo
    return StoryNodeRepository(get_database())


# Service 依赖
def get_novel_service() -> NovelService:
    """获取 Novel 服务

    Returns:
        NovelService 实例
    """
    return NovelService(
        get_novel_repository(),
        get_chapter_repository(),
        get_story_node_repository()
    )


def get_chapter_renumber_coordinator():
    """删章后章号侧车数据（伏笔 JSON、快照内嵌 JSON、向量元数据）重排编排。"""
    from application.novel.chapter_renumber.coordinator import (
        build_default_chapter_renumber_coordinator,
    )

    return build_default_chapter_renumber_coordinator(
        db=get_database(),
        foreshadowing_repository=get_foreshadowing_repository(),
        vector_store=get_vector_store(),
    )


def get_chapter_service() -> ChapterService:
    """获取 Chapter 服务

    Returns:
        ChapterService 实例
    """
    from infrastructure.persistence.database.sqlite_chapter_review_repository import SqliteChapterReviewRepository
    
    review_repo = SqliteChapterReviewRepository(get_database())
    return ChapterService(
        get_chapter_repository(), 
        get_novel_repository(),
        review_repo,
        chapter_renumber_coordinator=get_chapter_renumber_coordinator(),
    )


@lru_cache
def get_background_task_service():
    """单例后台任务队列（API 进程内）：文风；章末 bundle（叙事+三元组+伏笔+故事线+张力+对话+剧情点）与管线同源单次 LLM。"""
    from application.engine.services.background_task_service import BackgroundTaskService
    from infrastructure.persistence.database.sqlite_storyline_repository import SqliteStorylineRepository
    from infrastructure.persistence.database.connection import get_database

    db = get_database()
    return BackgroundTaskService(
        voice_drift_service=get_voice_drift_service(),
        llm_service=get_llm_service(),
        foreshadowing_repo=get_foreshadowing_repository(),
        triple_repository=get_triple_repository(),
        knowledge_service=get_knowledge_service(),
        chapter_indexing_service=get_chapter_indexing_service(),
        storyline_repository=SqliteStorylineRepository(db),
        chapter_repository=get_chapter_repository(),
        plot_arc_repository=get_plot_arc_repository(),
        narrative_event_repository=get_narrative_event_repository(),
    )


def shutdown_background_task_service_if_initialized() -> None:
    """Stop the cached background task service without creating it during shutdown."""
    if get_background_task_service.cache_info().currsize <= 0:
        return
    service = get_background_task_service()
    service.shutdown()
    get_background_task_service.cache_clear()


@lru_cache
def get_chapter_aftermath_pipeline():
    """章节保存后统一管线（单例缓存，避免每次 PUT 请求重建 Pipeline + 8 个 Repository）。
    
    叙事/向量、文风、KG 推断；三元组与伏笔、故事线、张力、对话、剧情点、因果边、人物状态、债务在叙事同步中一次 LLM 落库。
    """
    from application.engine.services.chapter_aftermath_pipeline import ChapterAftermathPipeline
    from infrastructure.persistence.database.sqlite_storyline_repository import SqliteStorylineRepository
    from infrastructure.persistence.database.connection import get_database

    db = get_database()

    # ★ V8 Feed-forward: 因果边 / 人物状态 / 叙事债务 仓储
    causal_edge_repo = None
    character_state_repo = None
    debt_repo = None
    bible_repo = None

    try:
        causal_edge_repo = get_causal_edge_repository()
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("CausalEdgeRepository 初始化失败: %s", e)

    try:
        character_state_repo = get_character_state_repository()
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("CharacterStateRepository 初始化失败: %s", e)

    try:
        debt_repo = get_narrative_debt_repository()
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("NarrativeDebtRepository 初始化失败: %s", e)

    try:
        bible_repo = get_bible_repository()
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("BibleRepository 初始化失败: %s", e)

    return ChapterAftermathPipeline(
        knowledge_service=get_knowledge_service(),
        chapter_indexing_service=get_chapter_indexing_service(),
        llm_service=get_llm_service(),
        voice_drift_service=get_voice_drift_service(),
        triple_repository=get_triple_repository(),
        foreshadowing_repository=get_foreshadowing_repository(),
        storyline_repository=SqliteStorylineRepository(db),
        chapter_repository=get_chapter_repository(),
        plot_arc_repository=get_plot_arc_repository(),
        narrative_event_repository=get_narrative_event_repository(),
        causal_edge_repository=causal_edge_repo,
        character_state_repository=character_state_repo,
        debt_repository=debt_repo,
        bible_repository=bible_repo,
        unified_checkpoint_service=get_unified_checkpoint_service(),
        prop_lifecycle_syncer=_get_prop_lifecycle_syncer_safe(),
        evolution_snapshot_service=get_evolution_snapshot_service(),
        character_narrative_kernel=get_character_narrative_kernel(),
    )


def get_hosted_write_service() -> HostedWriteService:
    """托管连写：自动大纲 + 多章流式生成 + 可选落库。"""
    return HostedWriteService(
        get_auto_workflow(),
        get_chapter_service(),
        get_novel_service(),
        chapter_aftermath_pipeline=get_chapter_aftermath_pipeline(),
    )


@lru_cache
def get_llm_service():
    """获取动态 LLM 服务实例。

    返回长生命周期包装器：每次 generate/stream_generate 时重新读取当前激活配置，
    因此前台控制面板修改后无需重启 API / 守护进程即可生效。
    """
    return get_container().get_llm_service()


def get_setup_main_plot_suggestion_service():
    """向导 Step 4：主线候选推演服务。"""
    from application.blueprint.services.setup_main_plot_suggestion_service import (
        SetupMainPlotSuggestionService,
    )

    return SetupMainPlotSuggestionService(
        llm_service=get_llm_service(),
        bible_service=get_bible_service(),
        novel_service=get_novel_service(),
    )


def get_setup_plot_outline_service():
    """向导 Step 4：剧情总纲生成上下文服务。"""
    from application.blueprint.services.setup_plot_outline_service import SetupPlotOutlineService

    return SetupPlotOutlineService(
        llm_service=get_llm_service(),
        bible_service=get_bible_service(),
        novel_service=get_novel_service(),
    )


def get_bible_service() -> BibleService:
    """获取 Bible 服务

    Returns:
        BibleService 实例
    """
    from application.world.services.bible_location_triple_sync import BibleLocationTripleSyncService
    sync = BibleLocationTripleSyncService(get_triple_repository())
    return BibleService(
        get_bible_repository(),
        novel_repository=get_novel_repository(),
        chapter_repository=get_chapter_repository(),
        location_triple_sync=sync,
        unified_character_repository=get_unified_character_repository(),
    )


@lru_cache
def get_cast_service() -> CastService:
    """获取 Cast 服务（进程内单例，供关系图 TTL 缓存复用）。"""
    storage = get_storage()
    storage_root = storage.base_path
    return CastService(
        storage_root,
        knowledge_repository=get_knowledge_repository(),
    )


def get_knowledge_service() -> KnowledgeService:
    """获取 Knowledge 服务

    Returns:
        KnowledgeService 实例
    """
    return KnowledgeService(get_knowledge_repository())


def get_storyline_manager() -> StorylineManager:
    """获取 Storyline 管理器

    Returns:
        StorylineManager 实例
    """
    return StorylineManager(get_storyline_repository())


def get_consistency_checker() -> ConsistencyChecker:
    """获取一致性检查器

    Returns:
        ConsistencyChecker 实例
    """
    return ConsistencyChecker()


def get_embedding_service():
    """获取 Embedding 服务（优先从数据库读取配置，环境变量作为 fallback）。

    配置优先级：
    1. 数据库 embedding_config 表中的 mode / api_key / base_url / model / model_path / use_gpu
    2. 环境变量 EMBEDDING_SERVICE / EMBEDDING_MODEL_PATH 等
    3. 环境变量 EMBEDDING_MODEL / EMBEDDING_MODEL_PATH（无代码内写死的模型名）

    如果 VECTOR_STORE_ENABLED=false，返回 None。
    """
    fallback_settings = get_backend_settings()
    if not fallback_settings.vector_store.enabled:
        return None

    # 尝试从数据库读取配置
    _mode = "local"
    _api_key = ""
    _base_url = ""
    _model = ""
    _model_path = ""
    _use_gpu = True

    try:
        from application.ai.embedding_config_service import get_embedding_config_service
        cfg_svc = get_embedding_config_service()
        cfg = cfg_svc.get_config()
        _mode = cfg.mode
        _api_key = cfg.api_key
        _base_url = cfg.base_url
        _model = (cfg.model or "").strip()
        _model_path = (cfg.model_path or "").strip()
        _use_gpu = cfg.use_gpu
        logger.info(
            "Embedding 配置来源: 数据库 | mode=%s, model=%s, path=%s",
            _mode, _model, _model_path,
        )
    except Exception as exc:
        # 数据库不可用时回退到环境变量
        embedding_settings = get_backend_settings().embedding
        _mode = embedding_settings.service
        _api_key = embedding_settings.api_key
        _base_url = embedding_settings.base_url
        _model = embedding_settings.model
        _model_path = embedding_settings.model_path
        _use_gpu = embedding_settings.use_gpu
        logger.warning("读取嵌入配置失败，回退到环境变量: %s", exc)

    try:
        if _mode == "openai":
            live_settings = get_backend_settings()
            key = _api_key or live_settings.embedding.api_key or live_settings.llm.openai_api_key or ""
            if not key:
                logger.warning("embedding mode=openai 但未配置 API Key，向量检索已禁用")
                return None
            if not (_model or "").strip():
                logger.warning("embedding mode=openai 但未配置模型 ID（model / EMBEDDING_MODEL），向量检索已禁用")
                return None
            from infrastructure.ai.openai_embedding_service import OpenAIEmbeddingService
            logger.info("使用 OpenAI 嵌入服务 (DB配置): base_url=%s, model=%s", _base_url, _model)
            return OpenAIEmbeddingService(
                api_key=key,
                base_url=_base_url or None,
                model=_model,
            )
        else:
            # 默认 local 模式
            if not (_model_path or "").strip():
                logger.warning("embedding mode=local 但未配置 model_path，向量检索已禁用")
                return None
            from infrastructure.ai.local_embedding_service import LocalEmbeddingService
            logger.info("使用本地嵌入服务 (DB配置): path=%s, gpu=%s", _model_path, _use_gpu)
            return LocalEmbeddingService(model_name=_model_path, use_gpu=_use_gpu)
    except Exception as e:
        logger.warning("EmbeddingService 初始化失败: %s", e)
        return None


def get_chapter_indexing_service():
    """获取章节索引服务（依赖 VectorStore + Embedding，任一不可用则返回 None）。"""
    vs = get_vector_store()
    es = get_embedding_service()
    if vs is None or es is None:
        return None
    from application.analyst.services.chapter_indexing_service import ChapterIndexingService
    return ChapterIndexingService(vs, es)


def get_triple_indexing_service():
    """获取三元组索引服务（依赖 VectorStore + Embedding，任一不可用则返回 None）。
    
    用于将三元组向量化并支持语义检索。
    """
    vs = get_vector_store()
    es = get_embedding_service()
    if vs is None or es is None:
        return None
    from application.analyst.services.triple_indexing_service import TripleIndexingService
    return TripleIndexingService(vs, es)


_vector_store_singleton: Optional[VectorStore] = None
_vector_store_init_failed: bool = False


def get_vector_store() -> Optional[VectorStore]:
    """获取向量存储（单例，整个进程共享同一实例）

    默认使用本地 FAISS/轻量后端向量存储；显式配置 qdrant 时使用远程 Qdrant。

    环境变量配置：
    - VECTOR_STORE_ENABLED: 是否启用（"true" 启用，默认 "true"）
    - VECTOR_STORE_TYPE: chromadb 或 qdrant（默认 chromadb）
    - VECTOR_STORE_PATH: 本地存储路径（默认 "./data/chromadb"）

    Returns:
        VectorStore 实例或 None
    """
    global _vector_store_singleton, _vector_store_init_failed

    container = get_container()
    if _vector_store_singleton is None and not _vector_store_init_failed:
        container.reload_settings()
    if (
        _vector_store_singleton is None
        and not _vector_store_init_failed
        and (container._vector_store is not None or container._vector_store_init_failed)
    ):
        # Keep legacy tests and callers that reset module globals compatible.
        container.reset_vector_store()

    _vector_store_singleton = container.get_vector_store()
    _vector_store_init_failed = container._vector_store_init_failed
    return _vector_store_singleton


def get_relationship_engine() -> RelationshipEngine:
    """获取关系引擎

    Returns:
        RelationshipEngine 实例
    """
    from domain.bible.value_objects.relationship_graph import RelationshipGraph
    return RelationshipEngine(RelationshipGraph())


def get_context_builder() -> ContextBuilder:
    """获取上下文构建器

    Returns:
        ContextBuilder 实例
    """
    db = get_database()

    causal_edge_repo = None
    try:
        causal_edge_repo = get_causal_edge_repository()
    except Exception as e:
        logger.debug("CausalEdgeRepository 不可用（context_builder）: %s", e)

    character_state_repo = None
    try:
        character_state_repo = get_character_state_repository()
    except Exception as e:
        logger.debug("CharacterStateRepository 不可用（context_builder）: %s", e)

    debt_repo = None
    try:
        debt_repo = get_narrative_debt_repository()
    except Exception as e:
        logger.debug("NarrativeDebtRepository 不可用（context_builder）: %s", e)

    return ContextBuilder(
        bible_service=get_bible_service(),
        storyline_manager=get_storyline_manager(),
        relationship_engine=get_relationship_engine(),
        vector_store=get_vector_store(),
        novel_repository=get_novel_repository(),
        chapter_repository=get_chapter_repository(),
        plot_arc_repository=get_plot_arc_repository(),
        embedding_service=get_embedding_service(),
        foreshadowing_repository=get_foreshadowing_repository(),
        story_node_repository=get_story_node_repository(),
        bible_repository=get_bible_repository(),
        chapter_element_repository=get_chapter_element_repository(),
        triple_repository=get_triple_repository(),
        causal_edge_repository=causal_edge_repo,
        character_state_repository=character_state_repo,
        narrative_debt_repository=debt_repo,
        storyline_repository=get_storyline_manager().repository,
        confluence_point_repository=get_confluence_point_repository(),
        worldbuilding_repository=get_worldbuilding_repository(),
        evolution_presenter=get_context_presenter(),
        evolution_repository=get_evolution_repository(),
    )


def build_auto_workflow(llm_service: LLMService) -> AutoNovelGenerationWorkflow:
    """用指定 LLM 实例构造章节工作流（与守护进程、API 共用同一 provider 时注入同一实例）。"""
    from application.audit.services.conflict_detection_service import ConflictDetectionService
    from application.audit.services.cliche_scanner import ClicheScanner

    return AutoNovelGenerationWorkflow(
        context_builder=get_context_builder(),
        consistency_checker=get_consistency_checker(),
        storyline_manager=get_storyline_manager(),
        plot_arc_repository=get_plot_arc_repository(),
        llm_service=llm_service,
        state_extractor=get_state_extractor(),
        state_updater=get_state_updater(),
        bible_repository=get_bible_repository(),
        foreshadowing_repository=get_foreshadowing_repository(),
        voice_fingerprint_service=get_voice_fingerprint_service(),
        conflict_detection_service=ConflictDetectionService(),
        cliche_scanner=ClicheScanner(),
        evolution_gate_service=get_evolution_gate_service(),
    )


def get_auto_workflow() -> AutoNovelGenerationWorkflow:
    """获取自动小说生成工作流

    Returns:
        AutoNovelGenerationWorkflow 实例
    """
    llm_service = get_llm_service()
    if llm_runtime_is_mock(llm_service):
        logger.warning("No API key found, using MockProvider for workflow")
    else:
        logger.info(f"Using {llm_service.__class__.__name__} for workflow")

    return build_auto_workflow(llm_service)


def get_auto_bible_generator() -> AutoBibleGenerator:
    """获取自动 Bible 生成器

    Returns:
        AutoBibleGenerator 实例
    """
    llm_service = get_llm_service()
    if llm_runtime_is_mock(llm_service):
        logger.warning("No API key found, using MockProvider for Bible generation")
    else:
        logger.info(f"Using {llm_service.__class__.__name__} for Bible generation")

    # 导入 WorldbuildingService
    from application.world.services.worldbuilding_service import WorldbuildingService

    worldbuilding_repo = get_worldbuilding_repository()
    worldbuilding_service = WorldbuildingService(worldbuilding_repo)
    triple_repo = get_triple_repository()

    return AutoBibleGenerator(
        llm_service=llm_service,
        bible_service=get_bible_service(),
        worldbuilding_service=worldbuilding_service,
        triple_repository=triple_repo
    )


def get_state_extractor() -> StateExtractor:
    """获取状态提取器

    Returns:
        StateExtractor 实例
    """
    return StateExtractor(llm_service=get_llm_service())


def get_auto_knowledge_generator() -> AutoKnowledgeGenerator:
    """获取自动 Knowledge 生成器

    Returns:
        AutoKnowledgeGenerator 实例
    """
    return AutoKnowledgeGenerator(
        llm_service=get_llm_service(),
        knowledge_service=get_knowledge_service()
    )


def get_state_updater() -> StateUpdater:
    """获取状态更新器

    Returns:
        StateUpdater 实例
    """
    return StateUpdater(
        bible_repository=get_bible_repository(),
        foreshadowing_repository=get_foreshadowing_repository(),
        timeline_repository=get_timeline_repository(),
        storyline_repository=get_storyline_repository(),
        knowledge_service=get_knowledge_service()
    )


def get_beat_sheet_service():
    """获取节拍表生成服务

    Returns:
        BeatSheetService 实例
    """
    from application.blueprint.services.beat_sheet_service import BeatSheetService

    llm_service = get_llm_service()
    if llm_runtime_is_mock(llm_service):
        logger.warning("No API key found, using MockProvider for beat sheet generation")
    else:
        logger.info(f"Using {llm_service.__class__.__name__} for beat sheet generation")

    return BeatSheetService(
        beat_sheet_repo=get_beat_sheet_repository(),
        chapter_repo=get_chapter_repository(),
        storyline_repo=get_storyline_repository(),
        llm_service=llm_service,
        vector_store=get_vector_store(),
        bible_service=get_bible_service()
    )


def get_scene_generation_service():
    """获取场景生成服务

    Returns:
        SceneGenerationService 实例
    """
    from application.core.services.scene_generation_service import SceneGenerationService

    llm_service = get_llm_service()
    if llm_runtime_is_mock(llm_service):
        logger.warning("No API key found, using MockProvider for scene generation")
    else:
        logger.info(f"Using {llm_service.__class__.__name__} for scene generation")

    return SceneGenerationService(
        llm_service=llm_service,
        scene_director=get_scene_director_service(),
        vector_store=get_vector_store(),
        embedding_service=get_embedding_service()
    )


def get_scene_generation_context_provider():
    """获取场景生成上下文装配服务"""
    from application.core.services.scene_generation_context import (
        SceneGenerationContextProvider,
    )

    return SceneGenerationContextProvider(
        chapter_scene_repository=get_chapter_scene_repository(),
        chapter_repository=get_chapter_repository(),
        bible_service=get_bible_service(),
    )


def get_scene_director_service() -> "SceneDirectorService":
    """获取场景导演服务

    Returns:
        SceneDirectorService 实例
    """
    from application.engine.services.scene_director_service import SceneDirectorService

    llm_service = get_llm_service()
    if llm_runtime_is_mock(llm_service):
        logger.warning("No API key found, using MockProvider for scene director")
    else:
        logger.info(f"Using {llm_service.__class__.__name__} for scene director")
        
    return SceneDirectorService(llm_service=llm_service)


def get_narrative_entity_state_service() -> "NarrativeEntityStateService":
    """获取叙事实体状态服务

    Returns:
        NarrativeEntityStateService 实例
    """
    from application.analyst.services.narrative_entity_state_service import NarrativeEntityStateService
    from infrastructure.persistence.database.sqlite_entity_base_repository import SqliteEntityBaseRepository

    entity_base_repo = SqliteEntityBaseRepository(get_database())
    narrative_event_repo = get_narrative_event_repository()

    return NarrativeEntityStateService(entity_base_repo, narrative_event_repo)


def get_voice_vault_repository():
    """获取 Voice Vault 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_voice_vault_repo is not None:
            return _pg_voice_vault_repo
    return SqliteVoiceVaultRepository(get_database())


def get_voice_fingerprint_repository():
    """获取 Voice Fingerprint 仓储（PG 优先，SQLite 回退）"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_voice_fingerprint_repo is not None:
            return _pg_voice_fingerprint_repo
    return SQLiteVoiceFingerprintRepository(get_database())


def get_voice_sample_service() -> VoiceSampleService:
    """获取文风样本服务

    Returns:
        VoiceSampleService 实例
    """
    return VoiceSampleService(
        get_voice_vault_repository(),
        fingerprint_service=get_voice_fingerprint_service()
    )


def get_voice_fingerprint_service() -> VoiceFingerprintService:
    """获取文风指纹服务

    Returns:
        VoiceFingerprintService 实例
    """
    return VoiceFingerprintService(
        get_voice_fingerprint_repository(),
        get_voice_vault_repository()
    )


def get_voice_drift_service() -> VoiceDriftService:
    """获取文风漂移监控服务"""
    from infrastructure.persistence.database.sqlite_chapter_style_score_repository import (
        SqliteChapterStyleScoreRepository,
    )
    score_repo = SqliteChapterStyleScoreRepository(get_database())
    return VoiceDriftService(score_repo, get_voice_fingerprint_repository())


def get_macro_refactor_scanner():
    """获取宏观重构扫描器

    Returns:
        MacroRefactorScanner 实例
    """
    from application.audit.services.macro_refactor_scanner import MacroRefactorScanner

    narrative_event_repo = get_narrative_event_repository()
    return MacroRefactorScanner(narrative_event_repo)


def get_macro_refactor_proposal_service():
    """获取宏观重构提案服务

    Returns:
        MacroRefactorProposalService 实例
    """
    from application.audit.services.macro_refactor_proposal_service import MacroRefactorProposalService

    llm_service = get_llm_service()
    if llm_runtime_is_mock(llm_service):
        logger.warning("No API key found, using MockProvider for macro refactor proposals")
    else:
        logger.info(f"Using {llm_service.__class__.__name__} for macro refactor proposals")

    return MacroRefactorProposalService(llm_service)


def get_mutation_applier():
    """获取 Mutation 应用器

    Returns:
        MutationApplier 实例
    """
    from application.audit.services.mutation_applier import MutationApplier

    narrative_event_repo = get_narrative_event_repository()
    return MutationApplier(narrative_event_repo)


def get_macro_diagnosis_service():
    """获取宏观诊断服务

    Returns:
        MacroDiagnosisService 实例
    """
    from application.audit.services.macro_diagnosis_service import MacroDiagnosisService
    from application.audit.services.macro_refactor_scanner import MacroRefactorScanner

    db = get_database()
    narrative_event_repo = get_narrative_event_repository()
    scanner = MacroRefactorScanner(narrative_event_repo)
    return MacroDiagnosisService(db, scanner)


def get_tension_analyzer():
    """获取张力分析器

    Returns:
        TensionAnalyzer 实例
    """
    from application.analyst.services.tension_analyzer import TensionAnalyzer
    from infrastructure.ai.llm_client import LLMClient

    llm_provider = get_llm_service()
    if llm_runtime_is_mock(llm_provider):
        logger.warning("No API key found, using MockProvider for tension analyzer")
    else:
        logger.info(f"Using {llm_provider.__class__.__name__} for tension analyzer")

    llm_client = LLMClient(provider=llm_provider)
    narrative_event_repo = get_narrative_event_repository()
    return TensionAnalyzer(
        narrative_event_repo,
        llm_client,
        chapter_repository=get_chapter_repository(),
        plot_arc_repository=get_plot_arc_repository(),
    )


def get_sandbox_dialogue_service():
    """获取沙盘对白服务

    Returns:
        SandboxDialogueService 实例
    """
    from application.workbench.services.sandbox_dialogue_service import SandboxDialogueService

    narrative_event_repo = get_narrative_event_repository()
    return SandboxDialogueService(narrative_event_repo)


def get_chapter_review_service():
    """获取章节审稿服务

    Returns:
        ChapterReviewService 实例
    """
    from application.audit.services.chapter_review_service import ChapterReviewService
    from infrastructure.persistence.database.sqlite_chapter_repository import SqliteChapterRepository
    from infrastructure.persistence.database.sqlite_cast_repository import SqliteCastRepository
    from infrastructure.persistence.database.sqlite_timeline_repository import SqliteTimelineRepository
    from infrastructure.persistence.database.sqlite_storyline_repository import SqliteStorylineRepository
    from infrastructure.persistence.database.sqlite_foreshadowing_repository import SqliteForeshadowingRepository

    db = get_database()
    chapter_repo = SqliteChapterRepository(db)
    cast_repo = SqliteCastRepository(db)
    timeline_repo = SqliteTimelineRepository(db)
    storyline_repo = SqliteStorylineRepository(db)
    foreshadowing_repo = SqliteForeshadowingRepository(db)
    vector_store = get_vector_store()
    llm_service = get_llm_service()

    return ChapterReviewService(
        chapter_repo=chapter_repo,
        cast_repo=cast_repo,
        timeline_repo=timeline_repo,
        storyline_repo=storyline_repo,
        foreshadowing_repo=foreshadowing_repo,
        vector_store=vector_store,
        llm_service=llm_service
    )


def get_chapter_ai_review_service():
    """获取章节 AI 审阅服务"""
    from application.audit.services.chapter_ai_review_service import (
        ChapterAIReviewService,
    )

    return ChapterAIReviewService(get_llm_service())


def get_foreshadow_ledger_service():
    """获取伏笔台账服务

    Returns:
        伏笔台账服务实例
    """
    from application.analyst.services.foreshadow_ledger_service import ForeshadowLedgerService
    return ForeshadowLedgerService(get_foreshadowing_repository())


def get_checkpoint_store():
    """获取 Checkpoint 持久化存储（SQLite）

    Returns:
        CheckpointStore 实例
    """
    from engine.infrastructure.persistence.checkpoint_store import CheckpointStore
    return CheckpointStore(get_database())


def get_checkpoint_manager():
    """获取 Checkpoint 管理器

    Returns:
        CheckpointManager 实例
    """
    from engine.runtime.checkpoint_manager.manager import CheckpointManager
    return CheckpointManager(get_checkpoint_store())


def get_quality_guardrail():
    """获取质量护栏总控

    Returns:
        QualityGuardrail 实例
    """
    from engine.runtime.quality_guardrails.quality_guardrail import QualityGuardrail
    return QualityGuardrail()


def get_narrative_engine_read_facade():
    """叙事引擎只读门面（小说家工作流聚合）。"""
    from application.narrative_engine.read_facade import NarrativeEngineReadFacade
    from application.narrative_engine.story_phase_resolution import resolve_story_phase_payload

    return NarrativeEngineReadFacade(
        story_phase_resolver=lambda novel_id: resolve_story_phase_payload(
            novel_id,
            novel_service=get_novel_service(),
            chapter_repository=get_chapter_repository(),
        ),
        evolution_repository_factory=get_evolution_repository,
        context_presenter_factory=get_context_presenter,
        bible_service=get_bible_service(),
        sandbox_dialogue_service=get_sandbox_dialogue_service(),
    )


def get_evolution_repository():
    """章节演化仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_evolution_repo is not None:
            return _pg_evolution_repo
    from infrastructure.persistence.database.sqlite_evolution_repository import SqliteEvolutionRepository
    return SqliteEvolutionRepository(get_database())


def get_evolution_action_extractor():
    from application.evolution.services.action_extractor import EvolutionActionExtractor

    return EvolutionActionExtractor()


def get_evolution_reducer():
    from domain.evolution.reducer import EvolutionReducer

    return EvolutionReducer()


def get_context_presenter():
    from application.evolution.services.context_presenter import ContextPresenter

    return ContextPresenter()


def get_evolution_snapshot_service():
    from application.evolution.services.snapshot_service import EvolutionSnapshotService

    return EvolutionSnapshotService(
        snapshot_repository=get_evolution_repository(),
        action_extractor=get_evolution_action_extractor(),
        reducer=get_evolution_reducer(),
    )


def get_evolution_gate_service():
    from application.evolution.services.gate_service import EvolutionGateService

    return EvolutionGateService(get_evolution_repository(), get_unified_character_repository())


def get_evolution_override_service():
    from application.evolution.services.override_service import EvolutionOverrideService

    return EvolutionOverrideService(get_evolution_repository())


def get_unified_checkpoint_service():
    """统一 Checkpoint 服务（世界线管理）。"""
    from application.checkpoint.services.unified_checkpoint_service import UnifiedCheckpointService

    return UnifiedCheckpointService(
        db=get_database(),
        chapter_repository=get_chapter_repository(),
        foreshadowing_repo=get_foreshadowing_repository(),
    )


def get_unified_prop_repository():
    """统一道具仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_unified_prop_repo is not None:
            return _pg_unified_prop_repo
    from infrastructure.persistence.database.unified_prop_repository import SqliteUnifiedPropRepository
    return SqliteUnifiedPropRepository(get_database())


def get_prop_event_repository():
    """道具事件仓储（PG 优先，SQLite 回退）。"""
    if _use_pg():
        _ensure_pg_repos()
        if _pg_prop_event_repo is not None:
            return _pg_prop_event_repo
    from infrastructure.persistence.database.sqlite_prop_event_repository import SqlitePropEventRepository
    return SqlitePropEventRepository(get_database())


def _get_prop_lifecycle_syncer_safe():
    """构建 PropLifecycleSyncer（失败时返回 None，不阻断启动）。"""
    try:
        return get_prop_lifecycle_syncer()
    except Exception as e:
        import logging
        logging.getLogger(__name__).warning("PropLifecycleSyncer 初始化失败（非致命）: %s", e)
        return None


def get_prop_lifecycle_syncer():
    """构建 PropLifecycleSyncer，注入 PatternExtractor + LlmExtractor + TripleHandler。"""
    from application.prop.services.lifecycle_syncer import PropLifecycleSyncer
    from application.narrative.entity_resolver import EntityResolver
    from application.prop.extractors.pattern_extractor import PatternExtractor
    from application.prop.extractors.llm_extractor import LlmExtractor
    from application.prop.handlers.narrative_event_handler import NarrativePropEventHandler
    from application.prop.handlers.triple_handler import TriplePropEventHandler

    prop_repo = get_unified_prop_repository()
    event_repo = get_prop_event_repository()
    entity_resolver = EntityResolver(
        character_repo=get_unified_character_repository(),
        prop_repo=prop_repo,
    )
    extractors = [PatternExtractor()]
    try:
        extractors.append(LlmExtractor(get_llm_service(), entity_resolver))
    except Exception as e:
        logger.debug("dependencies: silent exception suppressed: %s", e)
    db = get_database()
    handlers = [
        NarrativePropEventHandler(get_narrative_event_repository()),
        TriplePropEventHandler(db),
    ]
    return PropLifecycleSyncer(prop_repo, event_repo, extractors, handlers)


def get_unified_prop_context_builder():
    """构建 PropContextBuilder，供 DAG ctx_prop_state 节点使用。"""
    from application.prop.services.prop_context_builder import PropContextBuilder
    return PropContextBuilder(
        get_unified_prop_repository(),
        get_prop_event_repository(),
    )
