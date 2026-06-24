"""
PromptRegistry — Prompt 模板注册表

按分类管理所有 Prompt 模板，支持：
- 从 YAML 文件批量加载
- 从数据库动态加载
- 按 key 精确查找
- 按 category 批量获取
- 模板验证（变量完整性检查）
"""

from __future__ import annotations

import logging
import os
from typing import Any, Dict, List, Optional

from .template import PromptTemplate

logger = logging.getLogger(__name__)


class PromptRegistry:
    """
    Prompt 模板注册表

    全局单例，管理所有 Prompt 模板的生命周期。
    启动时从 prompts/ 目录加载 YAML 文件，运行时可从数据库同步更新。
    """

    def __init__(self):
        self._templates: Dict[str, PromptTemplate] = {}
        self._by_category: Dict[str, List[str]] = {}

    # ------------------------------------------------------------------
    # 注册 / 注销
    # ------------------------------------------------------------------

    def register(self, template: PromptTemplate) -> None:
        """注册单个模板"""
        if not template.key:
            raise ValueError("PromptTemplate must have a non-empty key")

        self._templates[template.key] = template
        cat = template.category or "general"
        if cat not in self._by_category:
            self._by_category[cat] = []
        if template.key not in self._by_category[cat]:
            self._by_category[cat].append(template.key)
        logger.debug(f"Registered prompt template: {template.key}")

    def unregister(self, key: str) -> bool:
        """注销模板"""
        if key not in self._templates:
            return False
        template = self._templates.pop(key)
        cat = template.category or "general"
        if cat in self._by_category and key in self._by_category[cat]:
            self._by_category[cat].remove(key)
        return True

    def register_many(self, templates: List[PromptTemplate]) -> int:
        """批量注册"""
        count = 0
        for t in templates:
            try:
                self.register(t)
                count += 1
            except Exception as e:
                logger.error(f"Failed to register template {t.key}: {e}")
        return count

    # ------------------------------------------------------------------
    # 查询
    # ------------------------------------------------------------------

    def get(self, key: str) -> Optional[PromptTemplate]:
        """按 key 获取模板"""
        return self._templates.get(key)

    def get_by_category(self, category: str) -> List[PromptTemplate]:
        """按分类获取所有模板"""
        keys = self._by_category.get(category, [])
        return [self._templates[k] for k in keys if k in self._templates]

    def list_keys(self, category: Optional[str] = None) -> List[str]:
        """列出所有模板 key（可选按分类过滤）"""
        if category:
            return list(self._by_category.get(category, []))
        return list(self._templates.keys())

    def list_categories(self) -> List[str]:
        """列出所有分类"""
        return list(self._by_category.keys())

    def search(self, keyword: str) -> List[PromptTemplate]:
        """按关键词搜索模板（匹配 key/name/description）"""
        keyword_lower = keyword.lower()
        results = []
        for t in self._templates.values():
            if (keyword_lower in t.key.lower()
                    or keyword_lower in t.name.lower()
                    or keyword_lower in t.description.lower()):
                results.append(t)
        return results

    # ------------------------------------------------------------------
    # 统计
    # ------------------------------------------------------------------

    @property
    def total_count(self) -> int:
        return len(self._templates)

    def stats(self) -> Dict[str, Any]:
        """注册表统计"""
        return {
            "total_templates": len(self._templates),
            "total_categories": len(self._by_category),
            "categories": {
                cat: len(keys)
                for cat, keys in self._by_category.items()
            },
        }

    # ------------------------------------------------------------------
    # YAML 加载
    # ------------------------------------------------------------------

    def load_from_yaml(self, yaml_path: str) -> int:
        """
        从单个 YAML 文件加载模板

        YAML 格式：
        ```yaml
        key: generation.chapter_draft
        category: generation
        name: 章节草稿生成
        system_prompt: |
          你是一位专业的小说作家...
        user_prompt: |
          请撰写第{{ chapter_number }}章...
        variables: [chapter_number, outline, character_context]
        temperature: 0.8
        max_tokens: 4096
        description: 用于生成单章草稿的 Prompt
        ```
        """
        try:
            import yaml
        except ImportError:
            logger.error("PyYAML is required for YAML loading. Install with: pip install pyyaml")
            return 0

        count = 0
        try:
            with open(yaml_path, "r", encoding="utf-8") as f:
                data = yaml.safe_load(f)

            if isinstance(data, dict):
                # 单个模板
                template = PromptTemplate.from_dict(data)
                self.register(template)
                count = 1
            elif isinstance(data, list):
                # 多个模板
                for item in data:
                    template = PromptTemplate.from_dict(item)
                    self.register(template)
                    count += 1
        except Exception as e:
            logger.error(f"Failed to load YAML from {yaml_path}: {e}")

        return count

    def load_from_directory(self, directory: str) -> int:
        """从目录递归加载所有 YAML 文件"""
        import os
        total = 0
        if not os.path.isdir(directory):
            logger.warning(f"Prompt directory not found: {directory}")
            return 0

        for root, _, files in os.walk(directory):
            for filename in files:
                if filename.endswith((".yaml", ".yml")):
                    filepath = os.path.join(root, filename)
                    count = self.load_from_yaml(filepath)
                    total += count

        logger.info(f"Loaded {total} prompt templates from {directory}")
        return total

    # ------------------------------------------------------------------
    # 数据库同步（占位，实际从 PlotPilot API 拉取）
    # ------------------------------------------------------------------

    async def sync_from_db(self, api_base_url: str) -> int:
        """
        从 PlotPilot 数据库 API 同步 Prompt 模板

        调用 GET /api/v1/plot/llm/prompts/templates 获取所有模板。
        """
        try:
            import aiohttp

            async with aiohttp.ClientSession() as session:
                url = f"{api_base_url}/api/v1/plot/llm/prompts/templates"
                async with session.get(url) as resp:
                    if resp.status != 200:
                        logger.warning(f"Failed to sync prompts from DB: HTTP {resp.status}")
                        return 0

                    data = await resp.json()
                    templates_data = data.get("data", []) if isinstance(data, dict) else data

                    count = 0
                    for item in templates_data:
                        template = PromptTemplate(
                            key=item.get("key", item.get("id", "")),
                            category=item.get("category", "general"),
                            name=item.get("name", ""),
                            system_prompt=item.get("systemPrompt", ""),
                            user_prompt=item.get("userTemplate", ""),
                            variables=item.get("variables", []),
                            temperature=item.get("temperature", 0.7),
                            max_tokens=item.get("maxTokens", 2048),
                            description=item.get("description", ""),
                        )
                        self.register(template)
                        count += 1

                    logger.info(f"Synced {count} prompt templates from DB")
                    return count
        except Exception as e:
            logger.error(f"Failed to sync prompts from DB: {e}")
            return 0


# 全局单例
registry = PromptRegistry()
