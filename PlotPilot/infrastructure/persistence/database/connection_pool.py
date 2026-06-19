"""PostgreSQL 连接池 — 委托给 connection.DatabaseConnection（内部已使用 psycopg2 ThreadedConnectionPool）"""
import logging
from contextlib import contextmanager
from typing import Optional

from infrastructure.persistence.database.connection import DatabaseConnection, _pg_dsn, _db_instances

logger = logging.getLogger(__name__)


class PGConnectionPool:
    """PostgreSQL 连接池包装器，接口兼容原 SQLiteConnectionPool"""

    DEFAULT_POOL_SIZE = 5

    def __init__(self, dsn: str, pool_size: int = None):
        self.dsn = dsn
        self.pool_size = pool_size or self.DEFAULT_POOL_SIZE
        self._db: Optional[DatabaseConnection] = None

    def initialize(self):
        if self._db is None:
            self._db = DatabaseConnection(self.dsn, pool_size=self.pool_size)
            logger.info("PostgreSQL connection pool ready (size=%d)", self.pool_size)

    @contextmanager
    def get_connection(self):
        self.initialize()
        conn = self._db.get_connection()
        try:
            yield conn
        finally:
            self._db._put_connection(conn)

    def execute(self, sql: str, params: tuple = ()):
        return self._db.execute(sql, params)

    def execute_with_retry(self, sql: str, params: tuple = (), max_retries: int = None):
        return self._db.execute(sql, params)

    def fetch_one(self, sql: str, params: tuple = ()) -> Optional[dict]:
        return self._db.fetch_one(sql, params)

    def fetch_all(self, sql: str, params: tuple = ()) -> list:
        return self._db.fetch_all(sql, params)

    def close_all(self):
        if self._db:
            self._db.close_all()

    def get_stats(self) -> dict:
        return {
            "pool_size": self.pool_size,
            "type": "postgresql",
        }

    def health_check(self) -> bool:
        try:
            result = self._db.fetch_one("SELECT 1 as ok")
            return result and result.get("ok") == 1
        except Exception as e:
            logger.error("Database health check failed: %s", e)
            return False


# 全局连接池实例
_connection_pools: dict = {}


def get_connection_pool(db_path: str = None, pool_size: int = None, force_new: bool = False) -> PGConnectionPool:
    """获取全局 PostgreSQL 连接池实例"""
    dsn = _pg_dsn()
    if dsn not in _connection_pools or force_new:
        pool = PGConnectionPool(dsn, pool_size=pool_size)
        pool.initialize()
        _connection_pools[dsn] = pool
    return _connection_pools[dsn]
