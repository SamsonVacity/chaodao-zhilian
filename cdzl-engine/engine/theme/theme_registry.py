"""
ThemeRegistry — 题材 Agent 注册表

管理所有题材 Agent 的注册和查找。
支持按 ID 精确查找、模糊搜索、列出所有已注册题材。
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from .base_theme_agent import BaseThemeAgent, ThemeConfig

logger = logging.getLogger(__name__)


class ThemeRegistry:
    """题材 Agent 注册表"""

    def __init__(self):
        self._agents: Dict[str, BaseThemeAgent] = {}
        self._configs: Dict[str, ThemeConfig] = {}
        self._aliases: Dict[str, str] = {}  # alias -> theme_id

    # ------------------------------------------------------------------
    # 注册 / 注销
    # ------------------------------------------------------------------

    def register(self, agent: BaseThemeAgent, aliases: Optional[List[str]] = None) -> None:
        """注册题材 Agent"""
        theme_id = agent.get_theme_id()
        if not theme_id:
            raise ValueError("Theme agent must have a non-empty theme_id")

        self._agents[theme_id] = agent
        self._configs[theme_id] = agent.config
        logger.info(f"Registered theme agent: {theme_id} ({agent.get_theme_name()})")

        # 注册别名
        if aliases:
            for alias in aliases:
                self._aliases[alias] = theme_id

    def unregister(self, theme_id: str) -> bool:
        """注销题材 Agent"""
        if theme_id not in self._agents:
            return False
        self._agents.pop(theme_id)
        self._configs.pop(theme_id, None)
        # 清理别名
        self._aliases = {k: v for k, v in self._aliases.items() if v != theme_id}
        return True

    # ------------------------------------------------------------------
    # 查询
    # ------------------------------------------------------------------

    def get(self, theme_id: str) -> Optional[BaseThemeAgent]:
        """按 ID 获取 Agent（支持别名）"""
        actual_id = self._aliases.get(theme_id, theme_id)
        return self._agents.get(actual_id)

    def get_config(self, theme_id: str) -> Optional[ThemeConfig]:
        """按 ID 获取配置"""
        actual_id = self._aliases.get(theme_id, theme_id)
        return self._configs.get(actual_id)

    def get_all(self) -> List[BaseThemeAgent]:
        """获取所有已注册的 Agent"""
        return list(self._agents.values())

    def get_all_configs(self) -> List[ThemeConfig]:
        """获取所有配置"""
        return list(self._configs.values())

    def list_ids(self) -> List[str]:
        """列出所有题材 ID"""
        return list(self._agents.keys())

    def search(self, keyword: str) -> List[BaseThemeAgent]:
        """按关键词搜索题材"""
        keyword_lower = keyword.lower()
        results = []
        for agent in self._agents.values():
            cfg = agent.config
            if (keyword_lower in cfg.theme_id.lower()
                    or keyword_lower in cfg.theme_name.lower()
                    or keyword_lower in cfg.theme_name_en.lower()):
                results.append(agent)
        return results

    # ------------------------------------------------------------------
    # 统计
    # ------------------------------------------------------------------

    @property
    def count(self) -> int:
        return len(self._agents)

    def stats(self) -> Dict[str, Any]:
        return {
            "total_themes": len(self._agents),
            "theme_ids": list(self._agents.keys()),
            "aliases": self._aliases,
        }


# 全局单例
theme_registry = ThemeRegistry()
