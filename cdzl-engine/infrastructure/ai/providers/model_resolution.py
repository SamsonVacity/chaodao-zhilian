"""
Model Resolution — Route to appropriate LLM based on task/theme

Implements model selection logic:
- Theme-based routing (e.g., creative tasks → claude, technical → gpt-4)
- Cost optimization (simple tasks → smaller models)
- Fallback chains
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class ModelConfig:
    """Individual model configuration"""
    provider: str  # "openai", "anthropic", "gemini"
    model_name: str
    max_tokens: int = 4096
    cost_per_1k_tokens: float = 0.01
    capabilities: List[str] = field(default_factory=list)


class ModelResolver:
    """Routes tasks to appropriate LLM models based on theme and task type"""

    # Default model registry
    _MODELS: Dict[str, ModelConfig] = {}

    # Theme → Model mapping
    _THEME_MODEL_MAP: Dict[str, str] = {}

    # Task → Model mapping
    _TASK_MODEL_MAP: Dict[str, str] = {}

    @classmethod
    def register_model(cls, model_id: str, config: ModelConfig) -> None:
        """Register a model"""
        cls._MODELS[model_id] = config

    @classmethod
    def register_theme_mapping(cls, theme_id: str, model_id: str) -> None:
        """Map a theme to a preferred model"""
        cls._THEME_MODEL_MAP[theme_id] = model_id

    @classmethod
    def register_task_mapping(cls, task_type: str, model_id: str) -> None:
        """Map a task type to a preferred model"""
        cls._TASK_MODEL_MAP[task_type] = model_id

    @classmethod
    def resolve(
        cls,
        theme_id: str = None,
        task_type: str = "generation",
        fallback_model: str = "gpt-4o",
    ) -> ModelConfig:
        """
        Resolve which model to use

        Priority: theme → task → fallback
        """
        # Try theme-specific model
        if theme_id and theme_id in cls._THEME_MODEL_MAP:
            model_id = cls._THEME_MODEL_MAP[theme_id]
            if model_id in cls._MODELS:
                return cls._MODELS[model_id]

        # Try task-specific model
        if task_type in cls._TASK_MODEL_MAP:
            model_id = cls._TASK_MODEL_MAP[task_type]
            if model_id in cls._MODELS:
                return cls._MODELS[model_id]

        # Fallback
        if fallback_model in cls._MODELS:
            return cls._MODELS[fallback_model]

        # Ultimate fallback
        return ModelConfig(
            provider="openai",
            model_name=fallback_model,
        )

    @classmethod
    def get_model(cls, model_id: str) -> Optional[ModelConfig]:
        """Get model by ID"""
        return cls._MODELS.get(model_id)

    @classmethod
    def list_models(cls) -> List[str]:
        """List all registered model IDs"""
        return list(cls._MODELS.keys())

    @classmethod
    def estimate_cost(cls, model_id: str, token_count: int) -> float:
        """Estimate cost for given model and token count"""
        model = cls._MODELS.get(model_id)
        if not model:
            return 0.0
        return (token_count / 1000) * model.cost_per_1k_tokens


# Convenience function
def resolve_model_for_theme(theme_id: str, task_type: str = "generation") -> str:
    """Quick resolution: return model name for theme"""
    config = ModelResolver.resolve(theme_id=theme_id, task_type=task_type)
    return config.model_name


# Register default models
ModelResolver.register_model("gpt-4o", ModelConfig(
    provider="openai", model_name="gpt-4o", max_tokens=4096,
    cost_per_1k_tokens=0.01, capabilities=["generation", "analysis", "creative"],
))
ModelResolver.register_model("claude-sonnet", ModelConfig(
    provider="anthropic", model_name="claude-sonnet-4-20250514", max_tokens=4096,
    cost_per_1k_tokens=0.015, capabilities=["creative", "longform", "analysis"],
))
ModelResolver.register_model("gemini-flash", ModelConfig(
    provider="gemini", model_name="gemini-2.0-flash", max_tokens=8192,
    cost_per_1k_tokens=0.0005, capabilities=["generation", "fast"],
))

# Theme-specific mappings
ModelResolver.register_theme_mapping("wuxia", "claude-sonnet")
ModelResolver.register_theme_mapping("xianxia", "claude-sonnet")
ModelResolver.register_theme_mapping("historical", "claude-sonnet")
ModelResolver.register_theme_mapping("suspense", "gpt-4o")
ModelResolver.register_theme_mapping("scifi", "gpt-4o")

# Task-specific mappings
ModelResolver.register_task_mapping("analysis", "claude-sonnet")
ModelResolver.register_task_mapping("fast_generation", "gemini-flash")
