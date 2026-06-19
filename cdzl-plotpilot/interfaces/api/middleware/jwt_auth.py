"""JWT 认证中间件 — 共享超导智联 JWT_SECRET"""
import os
import logging

import jwt
from fastapi import Request, HTTPException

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


async def jwt_auth_middleware(request: Request, call_next):
    # 跳过不需要认证的路径
    if request.url.path in SKIP_PATHS:
        return await call_next(request)

    token = request.headers.get("Authorization", "").replace("Bearer ", "")
    if not token:
        raise HTTPException(status_code=401, detail="未登录")

    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        request.state.user_id = payload.get("sub", "")
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Token 已过期")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token 无效")

    return await call_next(request)
