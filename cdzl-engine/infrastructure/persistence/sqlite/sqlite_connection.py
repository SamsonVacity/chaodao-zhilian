"""
SQLite 连接管理 — 连接池、WAL 模式、重试
"""
from __future__ import annotations

import sqlite3
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path
from typing import Optional


@dataclass
class SQLiteConfig:
    """SQLite 连接配置"""
    db_path: str = "./data/plotpilot.db"
    wal_mode: bool = True
    timeout_ms: int = 5000
    max_retries: int = 3
    retry_delay_ms: int = 100
    foreign_keys: bool = True


class SQLiteConnection:
    """
    线程安全的 SQLite 连接

    特性:
    - 每线程独立连接（SQLite 线程模式）
    - WAL 模式提升并发读
    - 自动重试
    """

    def __init__(self, config: Optional[SQLiteConfig] = None):
        self.config = config or SQLiteConfig()
        self._local = threading.local()
        Path(self.config.db_path).parent.mkdir(parents=True, exist_ok=True)

    def _get_conn(self) -> sqlite3.Connection:
        """获取当前线程的连接"""
        if not hasattr(self._local, "conn") or self._local.conn is None:
            conn = sqlite3.connect(
                self.config.db_path,
                timeout=self.config.timeout_ms / 1000,
            )
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL" if self.config.wal_mode else "PRAGMA journal_mode=DELETE")
            conn.execute(f"PRAGMA foreign_keys={'ON' if self.config.foreign_keys else 'OFF'}")
            self._local.conn = conn
        return self._local.conn

    @contextmanager
    def cursor(self):
        """获取游标（自动事务管理）"""
        conn = self._get_conn()
        cursor = conn.cursor()
        try:
            yield cursor
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            cursor.close()

    def execute(self, sql: str, params=None) -> sqlite3.Cursor:
        """执行 SQL，带重试"""
        last_exc = None
        for attempt in range(self.config.max_retries + 1):
            try:
                conn = self._get_conn()
                cursor = conn.cursor()
                if params:
                    cursor.execute(sql, params)
                else:
                    cursor.execute(sql)
                conn.commit()
                return cursor
            except sqlite3.OperationalError as e:
                last_exc = e
                if "locked" in str(e).lower() and attempt < self.config.max_retries:
                    time.sleep(self.config.retry_delay_ms / 1000)
                    continue
                raise
        raise last_exc

    def executescript(self, sql: str) -> None:
        """执行多语句脚本"""
        conn = self._get_conn()
        conn.executescript(sql)
        conn.commit()

    def fetch_one(self, sql: str, params=None) -> Optional[sqlite3.Row]:
        """查询单行"""
        conn = self._get_conn()
        cursor = conn.cursor()
        if params:
            cursor.execute(sql, params)
        else:
            cursor.execute(sql)
        return cursor.fetchone()

    def fetch_all(self, sql: str, params=None) -> list[sqlite3.Row]:
        """查询多行"""
        conn = self._get_conn()
        cursor = conn.cursor()
        if params:
            cursor.execute(sql, params)
        else:
            cursor.execute(sql)
        return cursor.fetchall()

    def close(self):
        """关闭当前线程连接"""
        if hasattr(self._local, "conn") and self._local.conn:
            self._local.conn.close()
            self._local.conn = None

    def close_all(self):
        """关闭所有连接"""
        self.close()
