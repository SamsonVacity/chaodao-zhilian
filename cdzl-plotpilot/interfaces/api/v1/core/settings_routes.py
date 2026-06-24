"""设置 API 路由（多用户改造 Phase 4）

实现两级 LLM 配置 + Embedding 配置 + 扩展管理的 API 端点。

端点权限矩阵：
- /settings/llm/system         (GET/PUT)  admin
- /settings/llm/user           (GET/PUT)  user
- /settings/llm/user/reset     (POST)     user
- /settings/embedding          (GET/PUT)  admin
- /settings/extensions/status  (GET)      admin
"""
import logging
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from interfaces.api.dependencies import (
    get_current_user,
    require_admin,
    _resolve_user_filter,
)
from application.ai.two_level_llm_config_service import (
    LLMConfigService,
    LLMSystemConfig,
    LLMUserOverride,
    LLMResolvedConfig,
    get_llm_config_service,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/settings", tags=["settings"])


# ============================================================
# 请求/响应模型
# ============================================================

class UpdateSystemLLMConfigRequest(BaseModel):
    """更新系统级 LLM 配置请求（admin）"""
    writing_model: str = Field("", description="写作主力模型")
    system_model: str = Field("", description="系统/规划模型")
    knowledge_model: str = Field("", description="知识图谱模型")
    endpoint_mode: str = Field("unified", description="端点模式: unified | independent")
    config_json: Dict[str, Any] = Field(default_factory=dict, description="扩展配置")


class UpdateUserLLMConfigRequest(BaseModel):
    """更新用户级 LLM 覆盖配置请求（user）"""
    writing_model: Optional[str] = Field(None, description="覆盖写作模型（null=继承全局）")
    system_model: Optional[str] = Field(None, description="覆盖系统模型")
    knowledge_model: Optional[str] = Field(None, description="覆盖知识模型")
    temperature: Optional[float] = Field(None, ge=0, le=2, description="覆盖温度")
    max_tokens: Optional[int] = Field(None, gt=0, description="覆盖最大 token")
    config_json: Dict[str, Any] = Field(default_factory=dict, description="扩展覆盖配置")


class LLMConfigResponse(BaseModel):
    """LLM 配置响应"""
    success: bool = True
    data: Dict[str, Any]
    message: str = ""


# ============================================================
# System 级 LLM 配置（admin 专属）
# ============================================================

@router.get("/llm/system", response_model=LLMConfigResponse)
async def get_system_llm_config(
    user: dict = Depends(require_admin),
    service: LLMConfigService = Depends(get_llm_config_service),
):
    """获取系统级 LLM 配置（管理员全局默认）"""
    config = service.get_system_config()
    return LLMConfigResponse(
        data=config.model_dump(),
        message="系统级 LLM 配置",
    )


@router.put("/llm/system", response_model=LLMConfigResponse)
async def update_system_llm_config(
    request: UpdateSystemLLMConfigRequest,
    user: dict = Depends(require_admin),
    service: LLMConfigService = Depends(get_llm_config_service),
):
    """更新系统级 LLM 配置（管理员专属）"""
    config = LLMSystemConfig(
        writing_model=request.writing_model,
        system_model=request.system_model,
        knowledge_model=request.knowledge_model,
        endpoint_mode=request.endpoint_mode,
        config_json=request.config_json,
    )
    updated = service.set_system_config(config)
    return LLMConfigResponse(
        data=updated.model_dump(),
        message="系统级 LLM 配置已更新",
    )


# ============================================================
# User 级 LLM 配置（普通用户覆盖）
# ============================================================

@router.get("/llm/user", response_model=LLMConfigResponse)
async def get_user_llm_config(
    user: dict = Depends(get_current_user),
    service: LLMConfigService = Depends(get_llm_config_service),
):
    """获取当前用户的 LLM 覆盖配置 + 解析后的最终配置"""
    user_override = service.get_user_override(user["id"])
    resolved = service.resolve_config(user["id"])

    return LLMConfigResponse(
        data={
            "user_override": user_override.model_dump() if user_override else None,
            "resolved": resolved.model_dump(),
        },
        message="用户 LLM 配置（含解析后的最终配置）",
    )


@router.put("/llm/user", response_model=LLMConfigResponse)
async def update_user_llm_config(
    request: UpdateUserLLMConfigRequest,
    user: dict = Depends(get_current_user),
    service: LLMConfigService = Depends(get_llm_config_service),
):
    """更新当前用户的 LLM 覆盖配置"""
    config = LLMUserOverride(
        user_id=user["id"],
        writing_model=request.writing_model,
        system_model=request.system_model,
        knowledge_model=request.knowledge_model,
        temperature=request.temperature,
        max_tokens=request.max_tokens,
        config_json=request.config_json,
    )
    updated = service.set_user_override(config)
    return LLMConfigResponse(
        data=updated.model_dump(),
        message="用户 LLM 覆盖配置已更新",
    )


@router.post("/llm/user/reset", response_model=LLMConfigResponse)
async def reset_user_llm_config(
    user: dict = Depends(get_current_user),
    service: LLMConfigService = Depends(get_llm_config_service),
):
    """重置当前用户的 LLM 覆盖配置（回退到系统默认）"""
    service.reset_user_override(user["id"])
    resolved = service.resolve_config(user["id"])
    return LLMConfigResponse(
        data={"resolved": resolved.model_dump()},
        message="已重置为系统默认配置",
    )


# ============================================================
# 解析后的最终配置（供其他服务调用）
# ============================================================

@router.get("/llm/resolved", response_model=LLMConfigResponse)
async def get_resolved_llm_config(
    user: dict = Depends(get_current_user),
    service: LLMConfigService = Depends(get_llm_config_service),
):
    """获取当前用户解析后的最终 LLM 配置（user 覆盖 system，null fallback）"""
    resolved = service.resolve_config(user["id"])
    return LLMConfigResponse(
        data=resolved.model_dump(),
        message="解析后的最终 LLM 配置",
    )
