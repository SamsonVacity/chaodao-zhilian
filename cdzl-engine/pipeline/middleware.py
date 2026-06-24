"""
Pipeline Middleware — 管线中间件

Adds pre/post hooks to the pipeline:
- Pre-generation hooks: Context enrichment, CoT injection
- Post-generation hooks: Quality gates, telemetry
- Error hooks: Retry, fallback
"""
from __future__ import annotations

from abc import ABC, abstractmethod
from enum import Enum
from typing import Any, Callable, Dict, List, Optional


class MiddlewareHook(Enum):
    """Hook points in the pipeline"""
    PRE_CONTEXT = "pre_context"
    POST_CONTEXT = "post_context"
    PRE_BEAT = "pre_beat"
    POST_BEAT = "post_beat"
    PRE_PROMPT = "pre_prompt"
    POST_PROMPT = "post_prompt"
    PRE_LLM = "pre_llm"
    POST_LLM = "post_llm"
    PRE_COMPOSE = "pre_compose"
    POST_COMPOSE = "post_compose"
    PRE_GUARDRAIL = "pre_guardrail"
    POST_GUARDRAIL = "post_guardrail"
    ON_ERROR = "on_error"


class BaseMiddleware(ABC):
    """Base middleware class"""

    name: str = "base"
    hook: MiddlewareHook

    @abstractmethod
    async def process(self, context: Dict[str, Any]) -> Dict[str, Any]:
        """
        Process pipeline context at the hook point

        Args:
            context: Pipeline context as dict

        Returns:
            Modified context (or same if no modification)
        """
        ...


class PipelineMiddlewareManager:
    """Manages and executes pipeline middleware"""

    def __init__(self):
        self._middlewares: Dict[MiddlewareHook, List[BaseMiddleware]] = {
            hook: [] for hook in MiddlewareHook
        }

    def register(self, middleware: BaseMiddleware) -> None:
        """Register a middleware at its hook point"""
        self._middlewares[middleware.hook].append(middleware)

    def unregister(self, name: str) -> None:
        """Remove middleware by name"""
        for hook_list in self._middlewares.values():
            hook_list[:] = [m for m in hook_list if m.name != name]

    async def execute_hook(
        self,
        hook: MiddlewareHook,
        context: Dict[str, Any],
    ) -> Dict[str, Any]:
        """
        Execute all middlewares at a hook point

        Args:
            hook: The hook point
            context: Current pipeline context

        Returns:
            Pipeline context (potentially modified)
        """
        for middleware in self._middlewares.get(hook, []):
            try:
                context = await middleware.process(context)
            except Exception as e:
                context["_middleware_errors"] = context.get("_middleware_errors", [])
                context["_middleware_errors"].append({
                    "middleware": middleware.name,
                    "hook": hook.value,
                    "error": str(e),
                })
        return context

    def get_registered(self, hook: MiddlewareHook) -> List[str]:
        """Get names of middlewares registered at a hook"""
        return [m.name for m in self._middlewares.get(hook, [])]


# Built-in middleware examples

class TimingMiddleware(BaseMiddleware):
    """Records timing for each step"""

    name = "timing"
    hook = MiddlewareHook.POST_LLM

    async def process(self, context: Dict[str, Any]) -> Dict[str, Any]:
        import time
        context.setdefault("_timings", {})
        context["_timings"]["llm_call_completed"] = time.time()
        return context


class TokenCounterMiddleware(BaseMiddleware):
    """Counts tokens in generation"""

    name = "token_counter"
    hook = MiddlewareHook.POST_LLM

    async def process(self, context: Dict[str, Any]) -> Dict[str, Any]:
        raw_output = context.get("raw_output", "")
        if raw_output:
            context["_token_estimate"] = len(raw_output) // 2  # Rough: 2 chars ≈ 1 token
        return context


class GenreInjectionMiddleware(BaseMiddleware):
    """Injects genre-specific context before prompt"""

    name = "genre_injection"
    hook = MiddlewareHook.PRE_PROMPT

    def __init__(self, theme_id: str = ""):
        self._theme_id = theme_id

    async def process(self, context: Dict[str, Any]) -> Dict[str, Any]:
        if self._theme_id:
            genre_ctx = context.get("genre_context", {})
            genre_ctx["_injected_theme"] = self._theme_id
            context["genre_context"] = genre_ctx
        return context
