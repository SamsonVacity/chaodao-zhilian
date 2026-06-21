"""PostgreSQL 数据库连接（超导智联统一数据层）"""
import logging
import os
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Optional

import psycopg2
import psycopg2.extras
from psycopg2 import pool

logger = logging.getLogger(__name__)


def _database_asset_dir() -> Path:
    """存放 schema.sql 与 migrations/ 的目录。"""
    return Path(__file__).resolve().parent


def _pg_dsn() -> str:
    """从环境变量构建 PostgreSQL DSN。"""
    host = os.getenv("DB_HOST", "192.168.31.168")
    port = os.getenv("DB_PORT", "5433")
    user = os.getenv("DB_USERNAME", "superlink")
    password = os.getenv("DB_PASSWORD", "")
    dbname = os.getenv("DB_DATABASE", "superlink")
    return f"host={host} port={port} user={user} password={password} dbname={dbname}"


class DatabaseConnection:
    """PostgreSQL 连接池管理器（基于 psycopg2 ThreadedConnectionPool）

    接口兼容原 SQLite DatabaseConnection：execute / fetch_one / fetch_all / transaction
    """

    DEFAULT_POOL_SIZE = 20

    def __init__(self, dsn: str, pool_size: int = None):
        self.dsn = dsn
        self.pool_size = pool_size or self.DEFAULT_POOL_SIZE
        self._pool: Optional[pool.ThreadedConnectionPool] = None
        self._lock = threading.Lock()
        try:
            self._ensure_schema()
        except Exception as e:
            logger.error("DatabaseConnection.__init__: schema init failed (service may be degraded): %s", e)
            # 不抛出异常，允许服务以降级模式启动

    def _ensure_schema(self) -> None:
        """初始化数据库：执行 schema.sql 创建所有表（幂等，IF NOT EXISTS）"""
        import re

        self._init_pool()
        conn = self._pool.getconn()
        try:
            schema_path = _database_asset_dir() / "schema.sql"
            if schema_path.exists():
                with open(schema_path, 'r', encoding='utf-8') as f:
                    schema_sql = f.read()

                # 移除 SQL 注释（处理注释内的分号干扰）
                clean_sql = re.sub(r'--[^\n]*', '', schema_sql)
                clean_sql = re.sub(r'/\*[\s\S]*?\*/', '', clean_sql)

                # 按 ; 分割，过滤空语句
                raw_statements = [s.strip() for s in clean_sql.split(';') if s.strip()]
                if not raw_statements:
                    logger.warning("Schema file is empty, skipping")
                    return

                with conn.cursor() as cur:
                    for stmt in raw_statements:
                        # 跳过纯空 / 纯空白行
                        if not stmt:
                            continue
                        try:
                            cur.execute(stmt)
                            conn.commit()
                        except Exception as e:
                            conn.rollback()
                            err = str(e).lower()
                            if any(kw in err for kw in ('already exists', 'duplicate', 'does not exist')):
                                pass
                            else:
                                logger.warning("Schema statement failed: %s", e)
                logger.info("Database schema initialized (PostgreSQL)")
            else:
                logger.warning("Schema file not found: %s", schema_path)
        except Exception as e:
            conn.rollback()
            logger.error("Schema initialization failed: %s", e)
            raise
        finally:
            self._pool.putconn(conn)

    def _init_pool(self) -> None:
        if self._pool is not None:
            return
        with self._lock:
            if self._pool is not None:
                return
            try:
                self._pool = pool.ThreadedConnectionPool(
                    1, self.pool_size, self.dsn
                )
                logger.info("PostgreSQL connection pool initialized (min=1, max=%d)", self.pool_size)
            except Exception as e:
                logger.error("Failed to initialize PostgreSQL connection pool (DSN: %s): %s", self.dsn, e)
                raise RuntimeError(f"PostgreSQL connection pool initialization failed: {e}") from e

    def get_connection(self):
        """从连接池获取一个 psycopg2 连接。"""
        self._init_pool()
        if self._pool is None:
            raise RuntimeError("Database connection pool not initialized")
        return self._pool.getconn()

    def _put_connection(self, conn):
        """归还连接到池。"""
        if self._pool:
            self._pool.putconn(conn)

    @contextmanager
    def transaction(self):
        """事务上下文管理器。"""
        self._init_pool()
        conn = self._pool.getconn()
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            self._pool.putconn(conn)

    def execute(self, sql: str, params: tuple = ()):
        """执行 SQL，返回 DictCursor。"""
        self._init_pool()
        if self._pool is None:
            raise RuntimeError("Database connection pool not initialized")
        conn = self._pool.getconn()
        try:
            cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            cur.execute(sql, params)
            conn.commit()
            return cur
        except Exception:
            conn.rollback()
            raise
        finally:
            self._pool.putconn(conn)

    def cursor(self):
        """返回普通 Cursor（用于需要索引访问的代码）。"""
        self._init_pool()
        conn = self._pool.getconn()
        return conn.cursor()

    def execute_many(self, sql: str, params_list: list) -> None:
        """批量执行 SQL。"""
        if not params_list:
            return
        self._init_pool()
        conn = self._pool.getconn()
        try:
            cur = conn.cursor()
            cur.executemany(sql, params_list)
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            self._pool.putconn(conn)

    def commit(self) -> None:
        """提交当前事务（连接池模式下通常已自动提交）。"""
        pass

    def fetch_one(self, sql: str, params: tuple = ()) -> Optional[dict]:
        """查询单条记录，返回字典或 None。"""
        self._init_pool()
        conn = self._pool.getconn()
        try:
            cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            cur.execute(sql, params)
            row = cur.fetchone()
            return dict(row) if row else None
        finally:
            self._pool.putconn(conn)

    def fetch_all(self, sql: str, params: tuple = ()) -> list[dict]:
        """查询多条记录，返回字典列表。"""
        self._init_pool()
        conn = self._pool.getconn()
        try:
            cur = conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor)
            cur.execute(sql, params)
            rows = cur.fetchall()
            return [dict(row) for row in rows]
        finally:
            self._pool.putconn(conn)

    def close(self) -> None:
        """关闭当前连接（连接池模式下无需操作）。"""
        pass

    def close_all(self, skip_checkpoint: bool = False) -> None:
        """关闭所有连接池连接。"""
        if self._pool:
            self._pool.closeall()
            self._pool = None
            logger.info("All PostgreSQL connections closed")


# 全局数据库实例
_db_instance: Optional[DatabaseConnection] = None
_db_instances: dict[str, DatabaseConnection] = {}


def get_database(db_path: Optional[str] = None) -> DatabaseConnection:
    """获取全局 PostgreSQL 数据库实例。

    Args:
        db_path: 保留参数（兼容旧接口），实际使用环境变量 DSN。
    """
    global _db_instance
    if _db_instance is None:
        dsn = _pg_dsn()
        key = dsn
        if key not in _db_instances:
            _db_instances[key] = DatabaseConnection(dsn)
        _db_instance = _db_instances[key]
    return _db_instance


def get_connection_pool(db_path: Optional[str] = None):
    """获取全局连接池实例（推荐使用）。

    当前直接返回 DatabaseConnection，内部已使用 ThreadedConnectionPool。
    """
    return get_database(db_path)
