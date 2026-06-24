"""全局 JWT 鉴权中间件（多用户改造）

作为安全兜底层，拦截所有 /api/v1/ 请求（排除公开端点），
验证 JWT 并将 user 信息存入 request.state.user。

路由层通过 Depends(get_current_user) 获取 user 对象做权限判断；
即使路由未显式声明 Depends，中间件也会先验证 JWT。

公开端点（无需认证）：
- /api/v1/health
- /api/v1/docs, /api/v1/openapi.json, /api/v1/redoc
- /docs, /openapi.json, /redoc（FastAPI 内置文档）
- /favicon.svg
- /（根路径）
"""
import os
import logging
from typing import Set

import jwt
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)

# 超导智联 JWT 密钥（与 cdzl-backend 共享）
_JWT_SECRET = os.environ.get("JWT_SECRET", "")
_JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")

# 无需认证的路径前缀（公开端点）
_PUBLIC_PATHS: Set[str] = {
    "/api/v1/health",
    "/health",
    "/api/v1/docs",
    "/api/v1/openapi.json",
    "/api/v1/redoc",
    "/docs",
    "/openapi.json",
    "/redoc",
    "/favicon.svg",
    "/",
    "/assets",
}

# 无需认证的路径前缀匹配
_PUBLIC_PREFIXES = (
    "/docs",
    "/redoc",
    "/openapi",
    "/assets/",
    "/favicon",
)


def _is_public_path(path: str) -> bool:
    """判断路径是否为公开端点（无需认证）"""
    if path in _PUBLIC_PATHS:
        return True
    for prefix in _PUBLIC_PREFIXES:
        if path.startswith(prefix):
            return True
    return False


def _extract_token(request: Request) -> str:
    """从请求中提取 JWT token

    优先级：
    1. Authorization: Bearer <token>
    2. Query 参数 token（SSE 端点可能用此方式）
    """
    # 1. Authorization 头
    auth_header = request.headers.get("Authorization", "")
    if auth_header:
        token = auth_header
        if token.lower().startswith("bearer "):
            token = token[7:]
        token = token.strip()
        if token:
            return token

    # 2. Query 参数（SSE 长连接可能用此方式，因为 EventSource 不支持自定义头）
    token = request.query_params.get("token", "")
    if token:
        return token

    return ""


def _decode_jwt(token: str) -> dict:
    """解码 JWT，返回 payload 字典

    Raises:
        jwt.ExpiredSignatureError: token 过期
        jwt.InvalidTokenError: token 无效
    """
    return jwt.decode(token, _JWT_SECRET, algorithms=[_JWT_ALGORITHM])


class JWTAuthMiddleware(BaseHTTPMiddleware):
    """全局 JWT 鉴权中间件

    所有 /api/v1/ 请求（排除公开端点）必须携带有效 JWT。
    验证通过后将 user 信息存入 request.state.user，供路由层读取。
    """

    async def dispatch(self, request: Request, call_next):
        path = request.url.path

        # 公开端点直接放行
        if _is_public_path(path):
            return await call_next(request)

        # 非 /api/v1/ 路径放行（如静态资源、SPA fallback）
        if not path.startswith("/api/v1/"):
            return await call_next(request)

        # 提取并验证 token
        token = _extract_token(request)
        if not token:
            return JSONResponse(
                status_code=401,
                content={"detail": "缺少认证 token（Authorization: Bearer <token> 或 ?token=<token>）"},
                headers={"WWW-Authenticate": "Bearer"},
            )

        if not _JWT_SECRET:
            logger.error("JWT_SECRET 环境变量未配置，无法验证 token")
            return JSONResponse(
                status_code=500,
                content={"detail": "服务器 JWT 密钥未配置"},
            )

        try:
            payload = _decode_jwt(token)
        except jwt.ExpiredSignatureError:
            return JSONResponse(
                status_code=401,
                content={"detail": "Token 已过期"},
                headers={"WWW-Authenticate": "Bearer"},
            )
        except jwt.InvalidTokenError as e:
            return JSONResponse(
                status_code=401,
                content={"detail": f"Token 无效: {e}"},
                headers={"WWW-Authenticate": "Bearer"},
            )

        # 验证通过，将 user 信息存入 request.state
        user_id = payload.get("sub") or payload.get("user_id") or ""
        if not user_id:
            return JSONResponse(
                status_code=401,
                content={"detail": "Token 中缺少用户 ID (sub)"},
            )

        request.state.user = {
            "id": str(user_id),
            "username": payload.get("username", ""),
            "role": payload.get("role", "user"),
            "role_id": payload.get("roleId") or payload.get("role_id"),
        }

        return await call_next(request)
