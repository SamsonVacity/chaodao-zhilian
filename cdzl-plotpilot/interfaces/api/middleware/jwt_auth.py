"""全局 JWT 鉴权中间件（多用户改造）

作为安全兜底层，拦截所有 /api/v1/ 请求（排除公开端点），
验证 JWT 并将 user 信息存入 request.state.user。

路由层通过 Depends(get_current_user) 获取 user 对象做权限判断；
即使路由未显式声明 Depends，中间件也会先验证 JWT。

多用户改造增强：
- 自动从 URL path 提取 novel_id，对非管理员用户校验小说所有权
- 覆盖所有含 novel_id 的路由（无需逐个路由加注）
- 管理员（admin/maintainer/superadmin）直接放行

公开端点（无需认证）：
- /api/v1/health
- /api/v1/docs, /api/v1/openapi.json, /api/v1/redoc
- /docs, /openapi.json, /redoc（FastAPI 内置文档）
- /favicon.svg
- /（根路径）
"""
import os
import re
import logging
from typing import Set, Optional

import jwt
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

logger = logging.getLogger(__name__)

# 超导智联 JWT 密钥（与 cdzl-backend 共享）
_JWT_SECRET = os.environ.get("JWT_SECRET", "")
_JWT_ALGORITHM = os.environ.get("JWT_ALGORITHM", "HS256")

# 管理员角色
_ADMIN_ROLES = {"admin", "maintainer", "superadmin"}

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

# 从 URL path 提取 novel_id 的正则模式
# 匹配 /api/v1/novels/{novel_id} 或 /api/v1/{novel_id}/chapters 等
_NOVEL_ID_PATTERNS = [
    re.compile(r"/api/v1/novels/([a-zA-Z0-9_\-]+)"),  # /api/v1/novels/{id}
    re.compile(r"/api/v1/([^/]+)/chapters"),           # /api/v1/{novel_id}/chapters
    re.compile(r"/api/v1/([^/]+)/autopilot"),          # /api/v1/{novel_id}/autopilot
    re.compile(r"/api/v1/([^/]+)/bible"),              # /api/v1/{novel_id}/bible
    re.compile(r"/api/v1/([^/]+)/dag"),                # /api/v1/{novel_id}/dag
    re.compile(r"novel_id=([a-zA-Z0-9_\-]+)"),         # query 参数 novel_id=
]

# novel_id 缓存（user_id + novel_id → 是否有权限），避免重复查库
# 格式: {(user_id, novel_id): bool}
_novel_access_cache: dict[tuple[str, str], bool] = {}
_CACHE_MAX_SIZE = 1000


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


def _extract_novel_id(path: str, query_params) -> Optional[str]:
    """从 URL path 或 query 参数中提取 novel_id

    匹配模式：
    - /api/v1/novels/{novel_id}
    - /api/v1/{novel_id}/chapters
    - /api/v1/{novel_id}/autopilot
    - /api/v1/{novel_id}/bible
    - /api/v1/{novel_id}/dag
    - ?novel_id={novel_id}（query 参数）

    Returns:
        novel_id 字符串，如果未找到返回 None
    """
    # 先从 query 参数找
    novel_id = query_params.get("novel_id", "")
    if novel_id:
        return novel_id

    # 从 path 匹配
    for pattern in _NOVEL_ID_PATTERNS:
        match = pattern.search(path)
        if match:
            candidate = match.group(1)
            # 排除已知非 novel_id 的路径段
            if candidate not in ("novels", "chapters", "settings", "llm-control",
                                 "health", "docs", "openapi", "stats", "system",
                                 "anti-ai", "prompt", "export"):
                return candidate
    return None


def _check_novel_access(user_id: str, novel_id: str) -> bool:
    """校验用户是否有权访问指定小说

    查询 novels 表，检查 novel_id 的 user_id 是否匹配。
    带缓存，避免每次请求都查库。

    Args:
        user_id: 当前用户 ID
        novel_id: 小说 ID

    Returns:
        True 如果用户有权访问（或小说不存在），False 如果无权访问
    """
    cache_key = (user_id, novel_id)
    if cache_key in _novel_access_cache:
        return _novel_access_cache[cache_key]

    # 查询数据库
    try:
        from infrastructure.persistence.database.connection import get_database
        db = get_database()
        row = db.fetch_one(
            "SELECT 1 FROM novels WHERE id = ? AND user_id = ? LIMIT 1",
            (novel_id, user_id),
        )
        has_access = row is not None
    except Exception as e:
        logger.warning("Novel access check failed for user=%s novel=%s: %s, allowing", user_id, novel_id, e)
        has_access = True  # 查询失败时放行，避免阻断服务

    # 缓存结果
    if len(_novel_access_cache) < _CACHE_MAX_SIZE:
        _novel_access_cache[cache_key] = has_access
    else:
        # 缓存满时清空重建
        _novel_access_cache.clear()
        _novel_access_cache[cache_key] = has_access

    return has_access


class JWTAuthMiddleware(BaseHTTPMiddleware):
    """全局 JWT 鉴权中间件

    所有 /api/v1/ 请求（排除公开端点）必须携带有效 JWT。
    验证通过后将 user 信息存入 request.state.user，供路由层读取。

    多用户改造增强：
    - 自动从 URL 提取 novel_id
    - 非管理员用户自动校验小说所有权
    - 覆盖所有含 novel_id 的路由（无需逐个加注）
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
        user_id = str(payload.get("sub") or payload.get("user_id") or "")
        if not user_id:
            return JSONResponse(
                status_code=401,
                content={"detail": "Token 中缺少用户 ID (sub)"},
            )

        role = payload.get("role", "user")
        user = {
            "id": user_id,
            "username": payload.get("username", ""),
            "role": role,
            "role_id": payload.get("roleId") or payload.get("role_id"),
        }
        request.state.user = user

        # ★ 多用户改造：自动校验 novel_id 所有权（非管理员）
        # 从 URL 提取 novel_id，对普通用户校验是否有权访问
        if role not in _ADMIN_ROLES:
            novel_id = _extract_novel_id(path, request.query_params)
            if novel_id:
                if not _check_novel_access(user_id, novel_id):
                    return JSONResponse(
                        status_code=403,
                        content={"detail": f"无权访问该小说: {novel_id}"},
                    )

        return await call_next(request)

