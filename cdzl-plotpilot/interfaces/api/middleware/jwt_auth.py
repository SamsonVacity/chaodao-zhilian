"""JWT 认证中间件 — 共享超导智联 JWT_SECRET"""
import os
import logging

import jwt
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

logger = logging.getLogger(__name__)

JWT_SECRET = os.getenv("JWT_SECRET", "")
if not JWT_SECRET:
    raise RuntimeError("JWT_SECRET 环境变量未设置，拒绝启动")

JWT_ALGORITHM = "HS256"

# 无需认证的路径（健康检查、系统路由）
SKIP_PATHS = {
    "/plotpilot/health",
    "/health",
}


def _unauthorized(detail: str) -> JSONResponse:
    """直接返回 JSONResponse，避免在 Starlette middleware 层 raise HTTPException 被吞成 500"""
    return JSONResponse(
        status_code=401,
        content={"success": False, "message": detail, "code": "UNAUTHORIZED", "detail": detail},
    )


async def jwt_auth_middleware(request: Request, call_next):
    # 跳过不需要认证的路径
    if request.url.path in SKIP_PATHS:
        return await call_next(request)

    token = request.headers.get("Authorization", "").replace("Bearer ", "").strip()
    if not token:
        return _unauthorized("未登录")

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        request.state.user_id = payload.get("sub", "")
    except jwt.ExpiredSignatureError:
        return _unauthorized("Token 已过期")
    except jwt.InvalidTokenError:
        return _unauthorized("Token 无效")

    return await call_next(request)
