"""
PromptTemplate — 单个 Prompt 模板数据类

每个模板包含：
- key: 唯一标识符（如 "generation.chapter_draft"）
- category: 分类（generation/planning/character/world/bible/audit/analyst/governance）
- name: 人类可读名称
- system_prompt: 系统提示词模板
- user_prompt: 用户提示词模板
- variables: 所需变量列表
- temperature: 推荐温度
- max_tokens: 推荐最大 token 数
- description: 模板描述
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class PromptTemplate:
    """单个 Prompt 模板"""

    key: str
    category: str
    name: str
    system_prompt: str = ""
    user_prompt: str = ""
    variables: List[str] = field(default_factory=list)
    temperature: float = 0.7
    max_tokens: int = 2048
    description: str = ""
    metadata: Dict[str, Any] = field(default_factory=dict)

    def validate_variables(self, provided_vars: Dict[str, Any]) -> List[str]:
        """检查缺失的必需变量"""
        missing = []
        for var in self.variables:
            if var not in provided_vars or provided_vars[var] is None:
                missing.append(var)
        return missing

    def to_dict(self) -> Dict[str, Any]:
        return {
            "key": self.key,
            "category": self.category,
            "name": self.name,
            "system_prompt": self.system_prompt,
            "user_prompt": self.user_prompt,
            "variables": self.variables,
            "temperature": self.temperature,
            "max_tokens": self.max_tokens,
            "description": self.description,
            "metadata": self.metadata,
        }

    @classmethod
    def from_dict(cls, data: Dict[str, Any]) -> "PromptTemplate":
        return cls(
            key=data.get("key", ""),
            category=data.get("category", "general"),
            name=data.get("name", data.get("key", "")),
            system_prompt=data.get("system_prompt", ""),
            user_prompt=data.get("user_prompt", ""),
            variables=data.get("variables", []),
            temperature=data.get("temperature", 0.7),
            max_tokens=data.get("max_tokens", 2048),
            description=data.get("description", ""),
            metadata=data.get("metadata", {}),
        )
