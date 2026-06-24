"""
题材 Agent 系统

提供 11 种题材的专用写作 Agent，每种题材有独立的：
- 写作风格指南
- 节拍偏好
- 禁用词汇
- Prompt 增强策略
- 质量护栏权重调整

架构：
- BaseThemeAgent: 题材 Agent 抽象基类
- ThemeRegistry: 题材注册表
- ThemeIntegrator: 题材集成器（注入生成管线）
- FusionConfig: 多题材融合配置
- agents/: 具体题材实现
- skills/: 跨题材写作技能
"""

from .base_theme_agent import BaseThemeAgent, ThemeConfig
from .theme_registry import ThemeRegistry, theme_registry
from .theme_integrator import ThemeIntegrator
from .fusion_config import FusionConfig, create_fusion_config

__all__ = [
    "BaseThemeAgent",
    "ThemeConfig",
    "ThemeRegistry",
    "theme_registry",
    "ThemeIntegrator",
    "FusionConfig",
    "create_fusion_config",
]
