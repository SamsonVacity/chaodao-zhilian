"""JWT 认证中间件 — 共享超导智联 JWT_SECRET"""
import os
import logging
import contextvars

import jwt
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)

# 上下文变量：供 _verify_novel_ownership 等下游函数跨调用链读取当前用户角色
# 设置于中间件 dispatch() 入口，整个请求生命周期内可用
current_user_role: contextvars.ContextVar[str] = contextvars.ContextVar(
    "current_user_role", default="user"
)

JWT_SECRET = os.getenv("JWT_SECRET", "")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET 环境变量未设置，拒绝启动")

JWT_ALGORITHM = "HS256"

# 无需认证的路径（健康检查、系统路由）
SKIP_PATH_PREFIXES = {
    "/plotpilot/health",
    "/health",
    "/api/v1/workbench/prompts",
    "/api/v1/anti-ai/stats",
}


def _unauthorized(detail: str) -> JSONResponse:
    """直接返回 JSONResponse，避免在 Starlette middleware 层 raise HTTPException 被吞成 500"""
    return JSONResponse(
        status_code=401,
        content={"success": False, "message": detail, "code": "UNAUTHORIZED", "detail": detail},
    )


async def jwt_auth_middleware(request: Request, call_next):
    # 跳过不需要认证的路径
    path = request.url.path
    if any(path.startswith(prefix) for prefix in SKIP_PATH_PREFIXES):
        return await call_next(request)

    token = request.headers.get("Authorization", "").replace("Bearer ", "").strip()
    if not token:
        return _unauthorized("未登录")

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        request.state.user_id = payload.get("sub", "")
        # 从超导智联 JWT 中提取用户角色（admin / user 等），供多用户隔离的权限校验使用
        user_role = payload.get("role", "user") or "user"
        request.state.user_role = user_role
        current_user_role.set(user_role)
    except jwt.ExpiredSignatureError:
        return _unauthorized("Token 已过期")
    except jwt.InvalidTokenError:
        return _unauthorized("Token 无效")

    return await call_next(request)
