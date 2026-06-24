"""
Prompt 模板管理系统

提供统一的 Prompt 模板注册、加载、变量插值功能。
支持从 YAML 文件加载模板，也支持数据库驱动的模板管理。

架构：
- PromptTemplate: 单个模板定义（system + user）
- PromptRegistry: 模板注册表（按分类索引）
- PromptRenderer: 模板渲染器（Jinja2 风格变量插值）
"""

from .template import PromptTemplate
from .registry import PromptRegistry, registry
from .renderer import PromptRenderer, renderer

__all__ = [
    "PromptTemplate",
    "PromptRegistry",
    "registry",
    "PromptRenderer",
    "renderer",
]
