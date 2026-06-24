"""PostgreSQL 连接池管理

多用户改造：从 SQLite 切换到 PostgreSQL（与超导智联共享数据库实例）。

提供 asyncpg 连接池，供 PG 仓储使用。与原版 SQLite DatabaseConnection 并存，
通过环境变量 DATABASE_URL 控制是否启用 PostgreSQL。

连接字符串格式：
    postgresql://user:password@host:port/database

密码中如含特殊字符（@、!、# 等），需在 DATABASE_URL 中进行 URL 编码。
"""
import os
import logging
from typing import Optional
from urllib.parse import urlparse, quote

import asyncpg

logger = logging.getLogger(__name__)

# 全局连接池实例（进程内单例）
_pg_pool: Optional[asyncpg.Pool] = None


def _parse_database_url(url: str) -> dict:
    """解析 DATABASE_URL，提取连接参数。

    处理密码中的特殊字符（如 @ ! # 等），asyncpg 需要原始值而非 URL 编码值。
    """
    parsed = urlparse(url)
    return {
        "host": parsed.hostname or "localhost",
        "port": parsed.port or 5432,
        "user": parsed.username or "postgres",
        "password": parsed.password or "",  # urlparse 自动解码 %40 → @
        "database": parsed.path.lstrip("/") or "postgres",
    }


async def get_pg_pool() -> asyncpg.Pool:
    """获取 PostgreSQL 连接池（单例）

    首次调用时创建连接池，后续调用返回同一实例。
    连接池参数：
    - min_size=5: 最小连接数
    - max_size=20: 最大连接数
    - command_timeout=30: 单条 SQL 超时 30 秒

    Returns:
        asyncpg.Pool 实例

    Raises:
        RuntimeError: DATABASE_URL 未配置
        asyncpg.PostgresError: 连接失败
    """
    global _pg_pool
    if _pg_pool is not None and not _pg_pool._closed:
        return _pg_pool

    db_url = os.environ.get("DATABASE_URL")
    if not db_url:
        raise RuntimeError(
            "DATABASE_URL 环境变量未设置，无法连接 PostgreSQL。"
            "请在 .env 或 Docker 环境变量中配置 DATABASE_URL。"
        )

    params = _parse_database_url(db_url)

    logger.info(
        "初始化 PostgreSQL 连接池: %s@%s:%s/%s",
        params["user"], params["host"], params["port"], params["database"],
    )

    _pg_pool = await asyncpg.create_pool(
        host=params["host"],
        port=params["port"],
        user=params["user"],
        password=params["password"],
        database=params["database"],
        min_size=5,
        max_size=20,
        command_timeout=30,
    )

    logger.info("PostgreSQL 连接池已就绪 (min=5, max=20)")
    return _pg_pool


async def close_pg_pool() -> None:
    """关闭 PostgreSQL 连接池（应用关闭时调用）"""
    global _pg_pool
    if _pg_pool is not None and not _pg_pool._closed:
        await _pg_pool.close()
        _pg_pool = None
        logger.info("PostgreSQL 连接池已关闭")


async def get_pg_connection() -> asyncpg.Connection:
    """获取一个 PostgreSQL 连接（上下文管理器用法）

    用法:
        pool = await get_pg_pool()
        async with pool.acquire() as conn:
            row = await conn.fetchrow("SELECT * FROM novels WHERE id = $1", novel_id)

    Returns:
        asyncpg.Connection（通过 pool.acquire() 获取）
    """
    pool = await get_pg_pool()
    return pool.acquire()


class PgConnectionContext:
    """便捷的连接上下文管理器

    用法:
        async with PgConnectionContext() as conn:
            rows = await conn.fetch("SELECT * FROM novels")
    """

    def __init__(self):
        self._conn: Optional[asyncpg.Connection] = None

    async def __aenter__(self) -> asyncpg.Connection:
        pool = await get_pg_pool()
        self._conn = await pool.acquire()
        return self._conn

    async def __aexit__(self, exc_type, exc_val, exc_tb):
        if self._conn is not None:
            pool = await get_pg_pool()
            await pool.release(self._conn)
            self._conn = None
