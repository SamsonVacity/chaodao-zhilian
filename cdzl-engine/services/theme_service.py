"""
题材管理服务

提供题材 Agent 的注册、查询、切换等业务逻辑。
"""
import logging
from typing import Any, Dict, List, Optional

from ..engine.theme.base_theme_agent import BaseThemeAgent, ThemeConfig
from ..engine.theme.theme_registry import theme_registry
from ..engine.theme.theme_integrator import ThemeIntegrator
from ..engine.theme.fusion_config import FusionConfig, create_fusion_config

logger = logging.getLogger(__name__)


class ThemeService:
    """题材管理服务"""

    def __init__(self):
        self._ensure_default_agents()

    def _ensure_default_agents(self):
        """确保默认题材 Agent 已注册"""
        if theme_registry.count == 0:
            from ..engine.theme.agents.wuxia import WuxiaThemeAgent
            from ..engine.theme.agents.urban import UrbanThemeAgent
            from ..engine.theme.agents.fantasy import FantasyThemeAgent
            from ..engine.theme.agents.xianxia import XianxiaThemeAgent
            from ..engine.theme.agents.suspense import SuspenseThemeAgent
            from ..engine.theme.agents.scifi import SciFiThemeAgent
            from ..engine.theme.agents.historical import HistoricalThemeAgent
            from ..engine.theme.agents.military import MilitaryThemeAgent
            from ..engine.theme.agents.supernatural import SupernaturalThemeAgent
            from ..engine.theme.agents.gaming import GamingThemeAgent
            from ..engine.theme.agents.lightnovel import LightNovelThemeAgent
            from ..engine.theme.agents.romance import RomanceThemeAgent

            theme_registry.register(WuxiaThemeAgent(), aliases=["武侠", "wuxia"])
            theme_registry.register(UrbanThemeAgent(), aliases=["都市", "urban", "city"])
            theme_registry.register(FantasyThemeAgent(), aliases=["奇幻", "fantasy", "magic"])
            theme_registry.register(XianxiaThemeAgent(), aliases=["仙侠", "xianxia", "修仙"])
            theme_registry.register(SuspenseThemeAgent(), aliases=["悬疑", "suspense", "推理", "侦探"])
            theme_registry.register(SciFiThemeAgent(), aliases=["科幻", "scifi", "sci-fi", "未来"])
            theme_registry.register(HistoricalThemeAgent(), aliases=["历史", "historical", "古代"])
            theme_registry.register(MilitaryThemeAgent(), aliases=["军事", "military", "战争"])
            theme_registry.register(SupernaturalThemeAgent(), aliases=["灵异", "supernatural", "恐怖", "horror"])
            theme_registry.register(GamingThemeAgent(), aliases=["游戏", "gaming", "网游", "电竞"])
            theme_registry.register(LightNovelThemeAgent(), aliases=["轻小说", "lightnovel", "light-novel"])
            theme_registry.register(RomanceThemeAgent(), aliases=["言情", "romance", "爱情", "恋爱"])
            logger.info(f"Registered {theme_registry.count} default theme agents")

    # ------------------------------------------------------------------
    # 查询
    # ------------------------------------------------------------------

    def list_themes(self) -> List[Dict[str, Any]]:
        """列出所有可用题材"""
        configs = theme_registry.get_all_configs()
        return [
            {
                "theme_id": c.theme_id,
                "theme_name": c.theme_name,
                "theme_name_en": c.theme_name_en,
                "description": c.style_guide[:200] if c.style_guide else "",
                "tropes": c.tropes,
                "recommended_temperature": c.recommended_temperature,
            }
            for c in configs
        ]

    def get_theme_detail(self, theme_id: str) -> Optional[Dict[str, Any]]:
        """获取题材详细信息"""
        agent = theme_registry.get(theme_id)
        if not agent:
            return None
        return {
            "theme_id": agent.get_theme_id(),
            "theme_name": agent.get_theme_name(),
            "config": agent.config.to_dict(),
            "system_prompt_enhancement": agent.get_system_prompt_enhancement(),
            "tropes_description": agent.get_tropes_description(),
            "forbidden_words": agent.get_forbidden_words(),
            "encouraged_words": agent.get_encouraged_words(),
        }

    def search_themes(self, keyword: str) -> List[Dict[str, Any]]:
        """搜索题材"""
        agents = theme_registry.search(keyword)
        return [
            {
                "theme_id": a.get_theme_id(),
                "theme_name": a.get_theme_name(),
            }
            for a in agents
        ]

    # ------------------------------------------------------------------
    # 集成器
    # ------------------------------------------------------------------

    def get_integrator(self, theme_id: Optional[str] = None) -> ThemeIntegrator:
        """获取题材集成器"""
        return ThemeIntegrator(theme_id)

    def build_genre_context(self, theme_id: Optional[str] = None) -> Dict[str, Any]:
        """构建题材上下文"""
        integrator = ThemeIntegrator(theme_id)
        return integrator.build_genre_context()

    # ------------------------------------------------------------------
    # 融合配置
    # ------------------------------------------------------------------

    def create_fusion(
        self,
        primary: str,
        secondaries: Optional[List[tuple]] = None,
        strategy: str = "weighted",
    ) -> Dict[str, Any]:
        """创建多题材融合配置"""
        fusion = create_fusion_config(primary, secondaries, strategy)
        return {
            "config": fusion.to_dict(),
            "beat_weights": fusion.get_effective_beat_weights(),
            "guardrail_adjustments": fusion.get_effective_guardrail_adjustments(),
        }

    # ------------------------------------------------------------------
    # 统计
    # ------------------------------------------------------------------

    def stats(self) -> Dict[str, Any]:
        return theme_registry.stats()


# 全局单例
theme_service = ThemeService()
